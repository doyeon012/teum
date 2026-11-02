import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';
import { ChallengesService, type Requester } from '../challenges/challenges.service.js';
import { apiError } from '../common/errors.js';
import { type AcceptInviteDto, type AcceptInviteResultDto, GROUP_MAX, type GroupDto, type GroupListDto, type InvitePreviewDto } from './groups.dto.js';

// RFC 4648 base32(헷갈리는 0·1·8·9 없음). 10자 = 50비트 — 맞히기는 공개 미리보기 1분 30회 제한과 함께 막는다.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newInviteCode(): string {
  return [...randomBytes(10)].map((b) => B32[b & 31]).join(''); // 256 = 32 × 8 이라 치우침 없음
}

type MemberRow = { group_id: string; user_id: string; nickname: string; deleted_at: Date | null };

// groups·group_members 소유(#38). groups → challenges 방향: 그룹 챌린지 조회·참여는 ChallengesService 를 부른다(코드설계 2-1).
// 닉네임은 users 를 읽기만 한다(UsersModule 이 저장소를 export — 다른 모듈과 같은 방식).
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
        const [{ id }] = (await em.query(`INSERT INTO groups (owner_id, name, invite_code) VALUES ($1, $2, $3) RETURNING id`, [me.id, name, code])) as [{ id: string }];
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
    const [found] = (await this.db.query(`SELECT id FROM groups WHERE invite_code = $1 AND closed_at IS NULL`, [code])) as { id: string }[];
    if (!found) throw apiError('NOT_FOUND', '끝난 초대예요');
    const plan =
      dto.challengeId === undefined
        ? null
        : await this.challenges.planJoin(me, dto.challengeId, { target: dto.target as number, minSessionMinutes: dto.minSessionMinutes }, now, found.id);
    const challenge = await this.db.transaction(async (em) => {
      // 잠그면서 코드를 다시 본다 — 그 사이 링크를 다시 만들었거나 닫혔으면 끝난 초대
      const [g] = (await em.query(`SELECT id FROM groups WHERE id = $1 AND invite_code = $2 AND closed_at IS NULL FOR UPDATE`, [found.id, code])) as { id: string }[];
      if (!g) throw apiError('NOT_FOUND', '끝난 초대예요');
      const [cur] = (await em.query(`SELECT left_at FROM group_members WHERE group_id = $1 AND user_id = $2`, [g.id, me.id])) as { left_at: Date | null }[];
      if (!cur || cur.left_at !== null) {
        const [{ n }] = (await em.query(`SELECT count(*)::int AS n FROM group_members WHERE group_id = $1 AND left_at IS NULL`, [g.id])) as [{ n: number }];
        if (n >= GROUP_MAX) throw apiError('GROUP_FULL');
        if (cur) await em.query(`UPDATE group_members SET left_at = NULL, joined_at = now() WHERE group_id = $1 AND user_id = $2`, [g.id, me.id]);
        else await em.query(`INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)`, [g.id, me.id]);
      }
      if (!plan) return null;
      const { joined: _joined, ...out } = await this.challenges.applyJoin(em, plan);
      return out;
    });
    return { group: await this.one(me.id, found.id), challenge };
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
    return groups.map((g) => ({
      id: g.id,
      name: g.name,
      inviteCode: g.invite_code,
      isOwner: g.owner_id === userId,
      members: members
        .filter((m) => m.group_id === g.id)
        .map((m) => ({ nickname: m.deleted_at ? '나간 사람' : m.nickname, isOwner: m.user_id === g.owner_id, isMe: m.user_id === userId })),
      challenges: challenges.filter((c) => c.groupId === g.id).map(({ id, name, joined }) => ({ id, name, joined })),
    }));
  }

  // 내가 지금 멤버인 열린 그룹. 아니면 404(남의 그룹은 있는지도 알리지 않음).
  private async activeGroupOf(em: EntityManager, userId: string, groupId: string): Promise<{ id: string; owner_id: string }> {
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
        const dup = e instanceof QueryFailedError && (e.driverError as { constraint?: string })?.constraint === 'uq_groups_invite_code';
        if (!dup || i >= 2) throw e;
      }
    }
  }
}
