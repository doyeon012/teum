import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';
import { countRange, currentPeriod } from '../challenges/period.js';
import { ChallengesService, type GroupChallenge, type Requester } from '../challenges/challenges.service.js';
import { msRange, restAdjustedTarget, type Rec } from '../review/aggregate.js';
import { type ChallengeProgress, type MemberInput, summarize } from './group-progress.js';
import { apiError } from '../common/errors.js';
import { addDays, kstDate } from '../common/kst.js';
import type { CheerEmoji } from './cheer.entity.js';
import {
  type AcceptInviteDto,
  type AcceptInviteResultDto,
  type CheerResultDto,
  GROUP_MAX,
  type GroupDto,
  type GroupListDto,
  type InvitePreviewDto,
  type SendCheerDto,
} from './groups.dto.js';

// RFC 4648 base32(헷갈리는 0·1·8·9 없음). 10자 = 50비트 — 맞히기는 공개 미리보기 1분 30회 제한과 함께 막는다.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newInviteCode(): string {
  return [...randomBytes(10)].map((b) => B32[b & 31]).join(''); // 256 = 32 × 8 이라 치우침 없음
}

type MemberRow = { group_id: string; user_id: string; nickname: string; deleted_at: Date | null };

// groups·group_members 소유(#38). groups → challenges 방향: 그룹 챌린지 조회·참여는 ChallengesService 를 부른다(코드설계 2-1).
// 닉네임은 users 를 읽기만 한다(UsersModule 이 저장소를 export — 다른 모듈과 같은 방식).
// 그룹 진행률(#39)은 집계라 challenge_members·member_periods·records·user_weeks 를 읽기 전용 SQL 로 직접 읽는다 — 코드설계 2-1 예외 (1).
@Injectable()
export class GroupsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly challenges: ChallengesService,
  ) {}

  // 만들기 — 만든 사람이 주인이자 첫 멤버(1명은 허용, 11-02).
  async create(me: Requester, name: string): Promise<GroupDto> {
    const id = await this.withFreshCode(async (code) => {
      return this.db.transaction(async (em) => {
        const [{ id }] = (await em.query(
          `INSERT INTO groups (owner_id, name, invite_code) VALUES ($1, $2, $3) RETURNING id`,
          [me.id, name, code],
        )) as [{ id: string }];
        await em.query(`INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)`, [id, me.id]);
        return id;
      });
    });
    return this.one(me.id, id);
  }

  // 내가 지금 멤버인 그룹(닫힌 그룹 빼고). 멤버 닉네임·그룹 챌린지(내 참여 여부)까지. 진행률은 #39.
  async list(me: Requester): Promise<GroupListDto> {
    return { groups: await this.groupsOf(this.db.manager, me.id) };
  }

  // 초대 링크 다시 만들기 — 주인만(멤버가 아니면 404, 멤버인데 주인이 아니면 403). 옛 코드는 바로 막힌다.
  async regenerateCode(me: Requester, groupId: string): Promise<{ inviteCode: string }> {
    const g = await this.activeGroupOf(this.db.manager, me.id, groupId);
    if (g.owner_id !== me.id) throw apiError('FORBIDDEN', '초대 링크는 그룹 주인만 다시 만들어요');
    const inviteCode = await this.withFreshCode(async (code) => {
      await this.db.query(`UPDATE groups SET invite_code = $2 WHERE id = $1`, [groupId, code]);
      return code;
    });
    return { inviteCode };
  }

  // 공개 미리보기. 닫힌 그룹·옛 코드는 404 "끝난 초대". c 는 그 그룹의 끝나지 않은 챌린지일 때만 보여 준다(아니면 무시).
  async preview(code: string, challengeId?: string): Promise<InvitePreviewDto> {
    const rows = (await this.db.query(
      `SELECT g.id, g.name, u.nickname, u.deleted_at,
              (SELECT count(*)::int FROM group_members gm WHERE gm.group_id = g.id AND gm.left_at IS NULL) AS n
         FROM groups g JOIN users u ON u.id = g.owner_id
        WHERE g.invite_code = $1 AND g.closed_at IS NULL`,
      [code],
    )) as { id: string; name: string; nickname: string; deleted_at: Date | null; n: number }[];
    if (rows.length === 0) throw apiError('NOT_FOUND', '끝난 초대예요');
    const g = rows[0];
    const name = challengeId ? await this.challenges.groupChallengeName(g.id, challengeId) : null;
    return {
      groupName: g.name,
      inviterNickname: g.deleted_at ? '나간 사람' : g.nickname,
      memberCount: g.n,
      full: g.n >= GROUP_MAX,
      challenge: name && challengeId ? { id: challengeId, name } : null,
    };
  }

  // 초대 수락 — 그룹 행을 FOR UPDATE 로 잠그고 세서 11번째를 막는다(GROUP_FULL). 멱등: 이미 멤버면 그대로.
  // 나갔던 사람은 같은 행을 되살린다(정원에 다시 셈). challengeId 가 오면 같은 트랜잭션에서 그 챌린지에 내 목표로 참여 —
  // 챌린지 쪽이 실패하면(목표가 측정에 안 맞음 등) 그룹 참여도 함께 되돌린다.
  // 챌린지 검사·틈 계산(planJoin)은 잠그기 전에 한다 — 잠금을 쥔 채 풀에서 연결을 하나 더 빌리지 않게(풀 5개, 리뷰 11-02).
  async accept(me: Requester, code: string, dto: AcceptInviteDto, now = new Date()): Promise<AcceptInviteResultDto> {
    if (dto.challengeId === undefined && (dto.target !== undefined || dto.minSessionMinutes != null)) {
      throw apiError('VALIDATION', '목표는 챌린지와 함께 보내요');
    }
    const [found] = (await this.db.query(`SELECT id FROM groups WHERE invite_code = $1 AND closed_at IS NULL`, [
      code,
    ])) as { id: string }[];
    if (!found) throw apiError('NOT_FOUND', '끝난 초대예요');
    const plan =
      dto.challengeId === undefined
        ? null
        : await this.challenges.planJoin(
            me,
            dto.challengeId,
            { target: dto.target as number, minSessionMinutes: dto.minSessionMinutes },
            now,
            found.id,
          );
    const challenge = await this.db.transaction(async (em) => {
      // 잠그면서 코드를 다시 본다 — 그 사이 링크를 다시 만들었거나 닫혔으면 끝난 초대
      const [g] = (await em.query(
        `SELECT id FROM groups WHERE id = $1 AND invite_code = $2 AND closed_at IS NULL FOR UPDATE`,
        [found.id, code],
      )) as { id: string }[];
      if (!g) throw apiError('NOT_FOUND', '끝난 초대예요');
      const [cur] = (await em.query(`SELECT left_at FROM group_members WHERE group_id = $1 AND user_id = $2`, [
        g.id,
        me.id,
      ])) as { left_at: Date | null }[];
      if (!cur || cur.left_at !== null) {
        const [{ n }] = (await em.query(
          `SELECT count(*)::int AS n FROM group_members WHERE group_id = $1 AND left_at IS NULL`,
          [g.id],
        )) as [{ n: number }];
        if (n >= GROUP_MAX) throw apiError('GROUP_FULL');
        if (cur)
          await em.query(
            `UPDATE group_members SET left_at = NULL, joined_at = now() WHERE group_id = $1 AND user_id = $2`,
            [g.id, me.id],
          );
        else await em.query(`INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)`, [g.id, me.id]);
      }
      if (!plan) return null;
      const { joined: _joined, ...out } = await this.challenges.applyJoin(em, plan);
      return out;
    });
    return { group: await this.one(me.id, found.id), challenge };
  }

  // 그룹 나가기(#41) — 멤버가 아니면 404. 한 트랜잭션: 내 group_members.left_at + 그 그룹 챌린지 참여 끊기 + 주인 넘기기/마지막이면 닫기.
  // 지난 기록·확정 숫자는 그대로(기록은 참여 행에 매달려 있고 행을 지우지 않음).
  async leave(me: Requester, groupId: string): Promise<void> {
    await this.db.transaction(async (em) => {
      if (!(await this.leaveTx(em, me.id, groupId))) throw apiError('NOT_FOUND');
    });
  }

  // 탈퇴(#41)의 그룹 몫 — AccountService 가 users 탈퇴와 같은 트랜잭션에서 부른다. 내가 지금 있는 그룹을 전부 나간다.
  async leaveAllTx(em: EntityManager, userId: string): Promise<void> {
    await em.query('DELETE FROM cheers WHERE from_user = $1 OR to_user = $1', [userId]); // 응원(#40)도 개인 흔적이라 같이(#90 A안)
    const rows = (await em.query(
      `SELECT group_id FROM group_members WHERE user_id = $1 AND left_at IS NULL ORDER BY group_id`,
      [userId],
    )) as { group_id: string }[];
    for (const r of rows) await this.leaveTx(em, userId, r.group_id); // group_id 순서로 잠가 두 탈퇴가 엇갈려도 교착이 덜 나게
  }

  // 나간 뒤 남은 사람(탈퇴 안 한, 들어온 순서) 중 첫 사람이 주인. 아무도 없으면 닫는다(초대 링크도 끝남). 멤버가 아니었으면 false.
  private async leaveTx(em: EntityManager, userId: string, groupId: string): Promise<boolean> {
    const [g] = (await em.query(`SELECT owner_id FROM groups WHERE id = $1 AND closed_at IS NULL FOR UPDATE`, [
      groupId,
    ])) as { owner_id: string }[];
    if (!g) return false;
    const left = (await em.query(
      `UPDATE group_members SET left_at = now() WHERE group_id = $1 AND user_id = $2 AND left_at IS NULL RETURNING user_id`,
      [groupId, userId],
    )) as [unknown[], number] | unknown[];
    const changed = Array.isArray(left[0]) ? (left[0] as unknown[]).length : (left as unknown[]).length;
    if (changed === 0) return false;
    const next = await this.nextOwner(em, groupId);
    if (!next) await em.query(`UPDATE groups SET closed_at = now() WHERE id = $1`, [groupId]);
    else if (g.owner_id === userId) await em.query(`UPDATE groups SET owner_id = $2 WHERE id = $1`, [groupId, next]);
    // 내가 만든 그룹 챌린지는 (바뀐 뒤의) 그룹 주인에게 — 닫히면 넘길 사람 없음
    const groupOwner = !next ? null : g.owner_id === userId ? next : g.owner_id;
    await this.challenges.leaveGroupChallenges(em, userId, groupId, groupOwner);
    return true;
  }

  // 남은 사람(탈퇴 안 한, 들어온 순서) 첫 사람. 탈퇴 중인 사람(users 행을 FOR UPDATE 로 잡고 있음)은 SKIP LOCKED 로 건너뛴다 —
  // 그 사람에게 넘기면 owner_id FK 검사가 그 행을 기다려 동시 탈퇴끼리 교착(리뷰 11-02 #41). 다 건너뛰었으면 정말 아무도 없는지
  // 잠금 없이 한 번 더 봐서(다른 이유로 잠깐 잠긴 사람만 있을 때) 그룹을 잘못 닫지 않는다.
  private async nextOwner(em: EntityManager, groupId: string): Promise<string | null> {
    const pick = (lock: string) =>
      em.query(
        `SELECT gm.user_id FROM group_members gm JOIN users u ON u.id = gm.user_id
          WHERE gm.group_id = $1 AND gm.left_at IS NULL AND u.deleted_at IS NULL
          ORDER BY gm.joined_at, gm.user_id LIMIT 1${lock}`,
        [groupId],
      ) as Promise<{ user_id: string }[]>;
    const [free] = await pick(' FOR KEY SHARE OF u SKIP LOCKED');
    if (free) return free.user_id;
    const [any] = await pick('');
    return any?.user_id ?? null;
  }

  private async one(userId: string, groupId: string): Promise<GroupDto> {
    const [g] = await this.groupsOf(this.db.manager, userId, groupId);
    if (!g) throw apiError('NOT_FOUND');
    return g;
  }

  private async groupsOf(em: EntityManager, userId: string, onlyId?: string): Promise<GroupDto[]> {
    const groups = (await em.query(
      `SELECT g.id, g.name, g.invite_code, g.owner_id
         FROM groups g JOIN group_members me ON me.group_id = g.id AND me.user_id = $1 AND me.left_at IS NULL
        WHERE g.closed_at IS NULL AND ($2::uuid IS NULL OR g.id = $2)
        ORDER BY me.joined_at`,
      [userId, onlyId ?? null],
    )) as { id: string; name: string; invite_code: string; owner_id: string }[];
    if (groups.length === 0) return [];
    const ids = groups.map((g) => g.id);
    const members = (await em.query(
      `SELECT gm.group_id, gm.user_id, u.nickname, u.deleted_at
         FROM group_members gm JOIN users u ON u.id = gm.user_id
        WHERE gm.group_id = ANY($1::uuid[]) AND gm.left_at IS NULL
        ORDER BY gm.joined_at`,
      [ids],
    )) as MemberRow[];
    const challenges = await this.challenges.groupChallenges(userId, ids);
    const progress = await this.progressOf(em, userId, challenges);
    // 받은 응원(#40): 이 그룹 챌린지에서 나에게 온 것, 최근 7일(KST) 새것부터 — 그룹마다 10개
    const received = (await em.query(
      `SELECT * FROM (
         SELECT c.group_id, ch.emoji, ch.on_date::text AS on_date, c.name AS challenge_name, u.nickname, u.deleted_at, ch.created_at
           FROM cheers ch JOIN challenge_members cm ON cm.id = ch.to_member JOIN challenges c ON c.id = cm.challenge_id
           JOIN users u ON u.id = ch.from_user
          WHERE ch.to_user = $1 AND c.group_id = ANY($2::uuid[]) AND ch.on_date >= $3::date
         UNION ALL -- 순위(30번)에서 사람에게 보낸 응원 — 보낸 사람과 지금 같이 있는 그룹 카드마다 '순위에서'(#124)
         SELECT gm.group_id, ch.emoji, ch.on_date::text, '순위에서', u.nickname, u.deleted_at, ch.created_at
           FROM cheers ch JOIN group_members gm ON gm.user_id = ch.from_user AND gm.left_at IS NULL AND gm.group_id = ANY($2::uuid[])
           JOIN users u ON u.id = ch.from_user
          WHERE ch.to_user = $1 AND ch.to_member IS NULL AND ch.on_date >= $3::date
       ) x ORDER BY created_at DESC`,
      [userId, ids, addDays(kstDate(new Date()), -6)],
    )) as {
      group_id: string;
      emoji: CheerEmoji;
      on_date: string;
      challenge_name: string;
      nickname: string;
      deleted_at: Date | null;
    }[];
    return groups.map((g) => ({
      id: g.id,
      name: g.name,
      inviteCode: g.invite_code,
      isOwner: g.owner_id === userId,
      members: members
        .filter((m) => m.group_id === g.id)
        .map((m) => ({
          nickname: m.deleted_at ? '나간 사람' : m.nickname,
          isOwner: m.user_id === g.owner_id,
          isMe: m.user_id === userId,
        })),
      challenges: challenges
        .filter((c) => c.groupId === g.id)
        .map(({ groupId: _g, ...c }) => ({ ...c, ...(progress.get(c.id) ?? { members: [], average: null }) })),
      cheers: received
        .filter((r) => r.group_id === g.id)
        .slice(0, 10)
        .map((r) => ({
          emoji: r.emoji,
          fromNickname: r.deleted_at ? '나간 사람' : r.nickname,
          challengeName: r.challenge_name,
          onDate: r.on_date,
        })),
    }));
  }

  // 그룹 챌린지마다 이번 기간 멤버 진행(#39). 쿼리 셋(참여+목표 / 기록 / 쉬어가기) → 계산은 group-progress.ts.
  // 멤버 = 그 챌린지에 참여 중이고 그 그룹에도 지금 있는 사람(그룹만 나간 사람이 남아 보이지 않게 — 둘을 묶는 건 #41).
  private async progressOf(
    em: EntityManager,
    userId: string,
    challenges: GroupChallenge[],
    now = new Date(),
  ): Promise<Map<string, ChallengeProgress>> {
    const out = new Map<string, ChallengeProgress>();
    if (challenges.length === 0) return out;
    const week = currentPeriod('week', now);
    const month = currentPeriod('month', now);
    const rows = (await em.query(
      `SELECT cm.id AS member_id, cm.challenge_id, cm.user_id, u.nickname, p.target, p.min_session_minutes
         FROM challenge_members cm
         JOIN challenges c ON c.id = cm.challenge_id
         JOIN users u ON u.id = cm.user_id
         JOIN group_members gm ON gm.group_id = c.group_id AND gm.user_id = cm.user_id AND gm.left_at IS NULL
         LEFT JOIN member_periods p ON p.member_id = cm.id AND p.period_start = CASE WHEN c.period = 'week' THEN $2::date ELSE $3::date END
        WHERE cm.challenge_id = ANY($1::uuid[]) AND cm.left_at IS NULL AND u.deleted_at IS NULL
        ORDER BY cm.joined_at, cm.id`, // 탈퇴한 사람은 빼고(정리는 #41), 이름이 같아도 순서가 흔들리지 않게(리뷰 11-02)
      [challenges.map((c) => c.id), week.start, month.start],
    )) as {
      member_id: string;
      challenge_id: string;
      user_id: string;
      nickname: string;
      target: number | null;
      min_session_minutes: number | null;
    }[];
    if (rows.length === 0) return out;
    // 기록은 두 기간을 다 덮는 창으로 한 번 — 기간별로 자르고 세는 건 progressOf(자정·기간 경계는 aggregate.ts 규칙 그대로)
    const monthCount = countRange('month', month); // 세는 범위 = 목요일 규칙 주(#124). 기간 행 키는 month.start 그대로
    const ranges = { week: msRange(week.start, week.end), month: msRange(monthCount.start, monthCount.end) };
    const from = new Date(Math.min(ranges.week.startMs, ranges.month.startMs));
    const to = new Date(Math.max(ranges.week.endMs, ranges.month.endMs));
    const recs = (await em.query(
      `SELECT member_id, started_at, ended_at, qty FROM records
        WHERE member_id = ANY($1::uuid[]) AND deleted_at IS NULL AND ended_at IS NOT NULL AND started_at < $3 AND ended_at >= $2`, // 월 00:00 정각에 끝난 횟수 기록도 — 회고·확정과 같게(리뷰 11-02)
      [rows.map((r) => r.member_id), from, to],
    )) as { member_id: string; started_at: Date; ended_at: Date; qty: number }[];
    const byMember = new Map<string, Rec[]>();
    for (const r of recs)
      byMember.set(r.member_id, [
        ...(byMember.get(r.member_id) ?? []),
        { startedAt: r.started_at, endedAt: r.ended_at, qty: r.qty },
      ]);
    // 쉬어간 주(#34): 이번 주 쉬면 주 챌린지는 '—', 달 챌린지는 그 달 쉰 주만큼 줄인 목표(aggregate.restAdjustedTarget — 회고·확정과 같게)
    const restRows = (await em.query(
      `SELECT user_id, week_start::text AS w FROM user_weeks WHERE user_id = ANY($1::uuid[]) AND is_rest AND week_start BETWEEN $2::date - 6 AND $3::date`,
      [
        [...new Set(rows.map((r) => r.user_id))],
        month.start < week.start ? month.start : week.start,
        month.end > week.end ? month.end : week.end,
      ],
    )) as { user_id: string; w: string }[];
    const restOf = new Map<string, Set<string>>();
    for (const r of restRows) restOf.set(r.user_id, (restOf.get(r.user_id) ?? new Set()).add(r.w));
    for (const c of challenges) {
      const inputs: MemberInput[] = rows
        .filter((r) => r.challenge_id === c.id)
        .map((r) => ({
          memberId: r.member_id,
          nickname: r.nickname,
          isMe: r.user_id === userId,
          resting: c.period === 'week' && (restOf.get(r.user_id)?.has(week.start) ?? false),
          target:
            r.target == null || c.period === 'week'
              ? r.target
              : restAdjustedTarget(r.target, month.start, month.end, restOf.get(r.user_id) ?? new Set()),
          minSessionMinutes: r.min_session_minutes,
          records: byMember.get(r.member_id) ?? [],
        }));
      out.set(c.id, summarize(c.measure, c.isHabit, ranges[c.period], inputs));
    }
    // 오늘 내가 보낸 응원(#40) — 앱이 눌린 이모지로 보이게(같은 것 하루 한 번)
    const sent = (await em.query(
      `SELECT to_member, emoji FROM cheers WHERE from_user = $1 AND on_date = $2::date AND to_member = ANY($3::uuid[])`,
      [userId, kstDate(now), rows.map((r) => r.member_id)],
    )) as { to_member: string; emoji: string }[];
    for (const p of out.values()) {
      p.members = p.members.map((m) => ({
        ...m,
        cheeredToday: m.isMe ? [] : sent.filter((x) => x.to_member === m.memberId).map((x) => x.emoji),
      }));
    }
    return out;
  }

  // 응원 보내기(#40). 그룹 진행률 멤버 줄(memberId)에서 — 그 그룹 챌린지에 지금 참여 중이고 그룹에도 있는 사람에게만, 나는 그 그룹의 지금 멤버.
  // 못 보내는 대상(남의 그룹·나간 사람·끝난 챌린지·혼자 챌린지)은 있는지도 알리지 않게 404, 나에게는 400. 같은 날 같은 이모지는 에러 없이 sent=false.
  async cheer(me: Requester, dto: SendCheerDto, now = new Date()): Promise<CheerResultDto> {
    if (!!dto.memberId === !!dto.toUserId) throw apiError('VALIDATION', 'memberId 와 toUserId 중 하나만 보내요');
    if (dto.toUserId) return this.cheerPerson(me, dto.toUserId, dto.emoji, now);
    const [t] = (await this.db.query(
      `SELECT cm.user_id, c.group_id FROM challenge_members cm
         JOIN challenges c ON c.id = cm.challenge_id AND c.archived_at IS NULL AND c.group_id IS NOT NULL
         JOIN groups g ON g.id = c.group_id AND g.closed_at IS NULL
         JOIN group_members them ON them.group_id = c.group_id AND them.user_id = cm.user_id AND them.left_at IS NULL
         JOIN group_members mine ON mine.group_id = c.group_id AND mine.user_id = $2 AND mine.left_at IS NULL
         JOIN users u ON u.id = cm.user_id AND u.deleted_at IS NULL
        WHERE cm.id = $1 AND cm.left_at IS NULL`,
      [dto.memberId, me.id],
    )) as { user_id: string; group_id: string }[];
    if (!t) throw apiError('NOT_FOUND');
    if (t.user_id === me.id) throw apiError('VALIDATION', '나에게는 응원을 못 보내요');
    const ins = (await this.db.query(
      `INSERT INTO cheers (from_user, to_user, to_member, emoji, on_date) VALUES ($1, $2, $3, $4, $5::date) ON CONFLICT DO NOTHING RETURNING id`,
      [me.id, t.user_id, dto.memberId, dto.emoji, kstDate(now)],
    )) as unknown[];
    return { emoji: dto.emoji, sent: ins.length > 0 };
  }

  // 순위(30번)에서 사람에게(#124) — 지금 같은 열린 그룹에 있는 사람만(친구 범위). to_member 없이, 같은 사람·이모지 하루 한 번(uq_cheers_person_daily)
  private async cheerPerson(me: Requester, toUserId: string, emoji: CheerEmoji, now: Date): Promise<CheerResultDto> {
    if (toUserId === me.id) throw apiError('VALIDATION', '나에게는 응원을 못 보내요');
    const [ok] = (await this.db.query(
      `SELECT 1 FROM group_members a JOIN groups g ON g.id = a.group_id AND g.closed_at IS NULL
         JOIN group_members b ON b.group_id = a.group_id AND b.user_id = $2 AND b.left_at IS NULL
         JOIN users u ON u.id = b.user_id AND u.deleted_at IS NULL
        WHERE a.user_id = $1 AND a.left_at IS NULL LIMIT 1`,
      [me.id, toUserId],
    )) as unknown[];
    if (!ok) throw apiError('NOT_FOUND');
    const ins = (await this.db.query(
      `INSERT INTO cheers (from_user, to_user, to_member, emoji, on_date) VALUES ($1, $2, NULL, $3, $4::date) ON CONFLICT DO NOTHING RETURNING id`,
      [me.id, toUserId, emoji, kstDate(now)],
    )) as unknown[];
    return { emoji, sent: ins.length > 0 };
  }

  // 다른 모듈(battles, #42)용 조회. 열린 그룹 한 줄 + 지금 인원. lock 이면 그 행을 FOR UPDATE(대결 만들기·수락이 한 줄로). 없거나 닫혔으면 null.
  async groupInfoTx(
    em: EntityManager,
    groupId: string,
    lock = false,
  ): Promise<{ id: string; name: string; ownerId: string; memberCount: number } | null> {
    const [g] = (await em.query(
      `SELECT id, name, owner_id FROM groups WHERE id = $1 AND closed_at IS NULL${lock ? ' FOR UPDATE' : ''}`,
      [groupId],
    )) as {
      id: string;
      name: string;
      owner_id: string;
    }[];
    if (!g) return null;
    const [{ n }] = (await em.query(
      'SELECT count(*)::int AS n FROM group_members WHERE group_id = $1 AND left_at IS NULL',
      [groupId],
    )) as [{ n: number }];
    return { id: g.id, name: g.name, ownerId: g.owner_id, memberCount: n };
  }

  // 다른 모듈(battles)용 조회. 내가 지금 멤버인 열린 그룹 id 들
  async myGroupIds(userId: string): Promise<string[]> {
    const rows = (await this.db.query(
      `SELECT g.id FROM groups g JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = $1 AND gm.left_at IS NULL WHERE g.closed_at IS NULL ORDER BY gm.joined_at`,
      [userId],
    )) as { id: string }[];
    return rows.map((r) => r.id);
  }

  // 내가 지금 멤버인 열린 그룹. 아니면 404(남의 그룹은 있는지도 알리지 않음).
  private async activeGroupOf(
    em: EntityManager,
    userId: string,
    groupId: string,
  ): Promise<{ id: string; owner_id: string }> {
    const [g] = (await em.query(
      `SELECT g.id, g.owner_id FROM groups g JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = $1 AND gm.left_at IS NULL
        WHERE g.id = $2 AND g.closed_at IS NULL`,
      [userId, groupId],
    )) as { id: string; owner_id: string }[];
    if (!g) throw apiError('NOT_FOUND');
    return g;
  }

  // 초대 코드가 겹치면(50비트라 사실상 없음) 새 코드로 두 번까지 다시.
  private async withFreshCode<T>(run: (code: string) => Promise<T>): Promise<T> {
    for (let i = 0; ; i++) {
      try {
        return await run(newInviteCode());
      } catch (e) {
        const dup =
          e instanceof QueryFailedError &&
          (e.driverError as { constraint?: string })?.constraint === 'uq_groups_invite_code';
        if (!dup || i >= 2) throw e;
      }
    }
  }
}
