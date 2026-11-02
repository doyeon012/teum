import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { decodeCursor, encodeCursor } from '../common/cursor.js';
import { apiError } from '../common/errors.js';
import { kstWeekStart } from '../common/kst.js';
import { User } from '../users/user.entity.js';
import { AdminAction } from './admin-action.entity.js';
import type { AdminUserDto, AdminUserRowDto, AdminUsersPageDto, AdminUsersQuery, AdminSummaryDto, UpdateAdminUserDto } from './admin.dto.js';

type Row = {
  id: string;
  nickname: string;
  name: string | null;
  email: string | null;
  role: 'user' | 'admin';
  created_at: Date;
  created_at_raw: string; // 커서용(µs 보존)
  last_seen_at: Date | null;
  disabled_at: Date | null;
  deleted_at: Date | null;
  challenge_count: number;
};

@Injectable()
export class AdminUsersService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  // 26번: 요약 3칸 + 사용자 줄(가입 새것부터, 커서). 집계 모듈 읽기 전용 SQL(코드설계 2장 예외 1) — 기록은 사람 수만 센다.
  async list(q: AdminUsersQuery, now = new Date()): Promise<AdminUsersPageDto> {
    // 요약의 '이번 주 기록'은 탈퇴자 빼고(사용자 수와 같은 기준), 주 = KST 월 00:00 ~ 다음 월 00:00
    const limit = q.limit ?? 50;
    const params: unknown[] = [];
    const add = (v: unknown) => {
      params.push(v);
      return `$${params.length}`;
    };
    const where: string[] = [];
    if (q.q) {
      const like = add(`%${q.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
      where.push(`((u.deleted_at IS NULL AND u.nickname ILIKE ${like}) OR u.name ILIKE ${like} OR u.email ILIKE ${like})`); // 탈퇴자 닉네임의 id 조각으로는 안 걸리게
    }
    const cursor = decodeCursor(q.cursor);
    if (cursor) where.push(`(u.created_at, u.id) < (${add(cursor.createdAt)}::timestamptz, ${add(cursor.id)}::uuid)`);
    const rows = (await this.db.query(
      `SELECT u.id, u.nickname, u.name, u.email, u.role, u.created_at, u.created_at::text AS created_at_raw,
              u.last_seen_at, u.disabled_at, u.deleted_at,
              (SELECT count(*)::int FROM challenge_members m JOIN challenges c ON c.id = m.challenge_id
                WHERE m.user_id = u.id AND m.left_at IS NULL AND c.archived_at IS NULL) AS challenge_count
         FROM users u
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY u.created_at DESC, u.id DESC
        LIMIT ${limit + 1}`,
      params,
    )) as Row[];
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      summary: await this.summary(now),
      items: page.map(rowToDto),
      nextCursor: rows.length > limit && last ? encodeCursor({ createdAt: last.created_at_raw, id: last.id }) : null,
    };
  }

  private async summary(now: Date): Promise<AdminSummaryDto> {
    const [r] = (await this.db.query(
      `SELECT (SELECT count(*)::int FROM users WHERE deleted_at IS NULL) AS users,
              (SELECT count(DISTINCT r.user_id)::int FROM records r JOIN users ru ON ru.id = r.user_id
                WHERE r.deleted_at IS NULL AND ru.deleted_at IS NULL
                  AND r.ended_at IS NOT NULL -- 켜진 타이머는 아직 기록 아님. 주를 넘는 기록은 겹치면 셈(#26, 회고·확정 크론과 같은 조건)
                  AND r.ended_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Seoul')
                  AND r.started_at < (($1::date + 7)::timestamp AT TIME ZONE 'Asia/Seoul')) AS recorded,
              (SELECT count(*)::int FROM inquiries WHERE status = 'open') AS open`,
      [kstWeekStart(now)],
    )) as { users: number; recorded: number; open: number }[];
    return { users: r!.users, recordedThisWeek: r!.recorded, openInquiries: r!.open };
  }

  // 막기/풀기·role 바꾸기. 대상 행을 잠그고 바꾼 뒤 같은 트랜잭션에서 admin_actions(전·후·이유).
  // 막힘은 가드가 요청마다 users 를 읽어 다음 요청부터 바로 403 — token_version 은 건드리지 않는다(풀면 그대로 다시 쓰게).
  async update(admin: User, targetId: string, body: UpdateAdminUserDto): Promise<AdminUserDto> {
    if (body.disabled === undefined && body.role === undefined) throw apiError('VALIDATION', '바꿀 칸이 없어요');

    return this.db.transaction(async (em) => {
      const users = em.getRepository(User);
      // 행위자·대상 둘 다 잠근다(id 순서 — 서로를 바꾸는 두 관리자가 교착하지 않게). 행위자를 다시 읽는 이유:
      // 가드가 읽은 뒤 다른 관리자가 나를 내렸을 수 있다. 행위자가 잠긴 채 관리자임을 확인하면 관리자는 항상 1명 이상 남는다(관리자 0명 방지).
      const lock = (id: string) => users.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      const [first, second] = targetId < admin.id ? [targetId, admin.id] : [admin.id, targetId];
      const a = await lock(first);
      const b = targetId === admin.id ? a : await lock(second);
      const actor = first === admin.id ? a : b;
      const cur = first === targetId ? a : b;
      if (!actor || actor.role !== 'admin' || actor.disabledAt || actor.deletedAt) throw apiError('NOT_FOUND');
      if (!cur || cur.deletedAt) throw apiError('NOT_FOUND'); // 탈퇴와 막기는 섞지 않는다(ERD 정책)

      const before = { disabledAt: cur.disabledAt, role: cur.role };
      const patch: Partial<User> = {};
      const actions: string[] = [];
      if (body.disabled !== undefined && body.disabled !== !!cur.disabledAt) {
        patch.disabledAt = body.disabled ? new Date() : null;
        actions.push(body.disabled ? 'disable_user' : 'enable_user');
      }
      if (body.role !== undefined && body.role !== cur.role) {
        patch.role = body.role;
        actions.push('change_role');
      }
      if (actions.length === 0) return toDto(cur); // 이미 그 상태 — 기록도 안 남김

      // 자기 계정은 여기서 못 바꾼다 — 자기 role 내리기·자기 막기(바로 잠김) 둘 다
      if (cur.id === admin.id) throw apiError('ADMIN_SELF');
      await users.update(cur.id, patch);
      const next = { ...cur, ...patch };
      await em.getRepository(AdminAction).insert(
        actions.map((action) => ({
          adminId: admin.id,
          action,
          targetType: 'user',
          targetId: cur.id,
          detail: { before, after: { disabledAt: next.disabledAt, role: next.role }, reason: body.reason || null } as object,
        })),
      );
      return toDto(next);
    });
  }
}

function toDto(u: User): AdminUserDto {
  return {
    id: u.id,
    nickname: u.nickname,
    name: u.name,
    email: u.email,
    role: u.role,
    createdAt: u.createdAt,
    lastSeenAt: u.lastSeenAt,
    disabledAt: u.disabledAt,
    deletedAt: u.deletedAt,
  };
}

function rowToDto(r: Row): AdminUserRowDto {
  return {
    id: r.id,
    nickname: r.deleted_at ? '나간 사람' : r.nickname, // 탈퇴자 닉네임의 id 조각은 안 보냄
    name: r.name,
    email: r.email,
    role: r.role,
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
    disabledAt: r.disabled_at,
    deletedAt: r.deleted_at,
    challengeCount: r.challenge_count,
  };
}
