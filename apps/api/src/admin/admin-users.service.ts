import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { apiError } from '../common/errors.js';
import { User } from '../users/user.entity.js';
import { AdminAction } from './admin-action.entity.js';
import type { AdminUserDto, UpdateAdminUserDto } from './admin.dto.js';

@Injectable()
export class AdminUsersService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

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
