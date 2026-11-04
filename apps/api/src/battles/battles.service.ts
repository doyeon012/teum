import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';
import { ChallengesService, type Requester } from '../challenges/challenges.service.js';
import { apiError } from '../common/errors.js';
import { addDays, kstWeekStart } from '../common/kst.js';
import { GroupsService } from '../groups/groups.service.js';
import { Battle } from './battle.entity.js';
import type { AcceptBattleDto, BattleDto, BattleInvitePreviewDto, CreateBattleDto } from './battles.dto.js';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
// 살아 있는 대결 — 그만두지 않았고 초대 중·수락. 한쪽 그룹이 닫혔으면(마지막 사람이 나감) 죽은 것으로 — 남은 그룹이 묶이지 않게
const LIVE = `stopped_at IS NULL AND status IN ('invited', 'accepted') AND NOT EXISTS (SELECT 1 FROM groups cg WHERE cg.id IN (battles.group_a, battles.group_b) AND cg.closed_at IS NOT NULL)`;

// 팀 대결 초대·수락·그만두기(#42). battles 소유, groups·challenges 위(코드설계 2장) — 그룹 정보·멤버 확인·그룹 챌린지는 그쪽 조회 메서드로.
// 한 그룹은 살아 있는 대결 하나만(초대 중·수락, 그만두지 않음). 만들기·수락은 관련 그룹 행을 id 순서로 잠그고 확인(두 주인이 동시에 눌러도 한 줄).
// 팀 단위만 — 개인 순위 없음. 점수·주 결과·다음 주 줄은 #43(확정 크론).
@Injectable()
export class BattlesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly groups: GroupsService,
    private readonly challenges: ChallengesService,
  ) {}

  async create(me: Requester, groupId: string, dto: CreateBattleDto): Promise<BattleDto> {
    if (dto.mode === 'avg' && dto.challengeId) throw apiError('VALIDATION', '평균 모드에서는 챌린지를 고르지 않아요');
    if (dto.challengeId && !(await this.challenges.groupChallengeName(groupId, dto.challengeId)))
      throw apiError('NOT_FOUND', '그 그룹 챌린지가 아니에요');
    const id = await this.withFreshCode((code) =>
      this.db.transaction(async (em) => {
        const g = await this.ownedTx(em, me.id, groupId);
        if (g.memberCount < 2) throw apiError('GROUP_TOO_SMALL', '대결은 2명 이상인 그룹부터예요');
        await this.assertFree(em, groupId);
        const saved = await em
          .getRepository(Battle)
          .save({
            groupA: groupId,
            mode: dto.mode,
            challengeA: dto.challengeId ?? null,
            inviteCode: code,
            status: 'invited',
          });
        return saved.id;
      }),
    );
    return this.dtoFor(me.id, id, groupId);
  }

  // 우리 그룹의 살아 있는 대결 — 그만뒀어도 그 주가 아직이면 '이번 주까지'로 보여 줌. 그룹 멤버만(아니면 404)
  async current(me: Requester, groupId: string, now = new Date()): Promise<BattleDto | null> {
    if (!(await this.groups.myGroupIds(me.id)).includes(groupId)) throw apiError('NOT_FOUND');
    const [row] = (await this.db.query(
      `SELECT id FROM battles WHERE (group_a = $1 OR group_b = $1)
          AND ((${LIVE}) OR (status = 'accepted' AND week_start >= $2::date))
        ORDER BY created_at DESC LIMIT 1`,
      [groupId, kstWeekStart(now)],
    )) as { id: string }[];
    return row ? this.dtoFor(me.id, row.id, groupId) : null;
  }

  async preview(me: Requester, rawCode: string): Promise<BattleInvitePreviewDto> {
    const b = await this.invited(rawCode);
    const a = await this.groups.groupInfoTx(this.db.manager, b.groupA);
    if (!a) throw apiError('NOT_FOUND', '끝난 초대예요');
    const [{ nickname, deleted_at }] = (await this.db.query('SELECT nickname, deleted_at FROM users WHERE id = $1', [
      a.ownerId,
    ])) as [{ nickname: string; deleted_at: Date | null }];
    const mine = [];
    for (const id of await this.groups.myGroupIds(me.id)) {
      const g = await this.groups.groupInfoTx(this.db.manager, id);
      if (!g || g.ownerId !== me.id) continue;
      const busy =
        (
          (await this.db.query(`SELECT 1 FROM battles WHERE (group_a = $1 OR group_b = $1) AND ${LIVE} LIMIT 1`, [
            id,
          ])) as unknown[]
        ).length > 0;
      const blocked =
        id === b.groupA
          ? '초대한 그룹이에요'
          : g.memberCount < 2
            ? '멤버가 2명 이상이어야 해요'
            : busy
              ? '이미 대결 중이에요'
              : null;
      const chs = (await this.challenges.groupChallenges(me.id, [id])).map((c) => ({ id: c.id, name: c.name }));
      mine.push({ id, name: g.name, memberCount: g.memberCount, blocked, challenges: chs });
    }
    return {
      groupName: a.name,
      ownerNickname: deleted_at ? '나간 사람' : nickname,
      memberCount: a.memberCount,
      mode: b.mode,
      challengeName: b.challengeA ? await this.challenges.groupChallengeName(b.groupA, b.challengeA) : null,
      myGroups: mine,
    };
  }

  // 수락 — 내가 주인인 그룹으로. 다음 주 월요일부터. 초대 코드는 지운다(한 번만).
  async accept(me: Requester, rawCode: string, dto: AcceptBattleDto, now = new Date()): Promise<BattleDto> {
    const b0 = await this.invited(rawCode);
    if (dto.groupId === b0.groupA) throw apiError('VALIDATION', '초대한 그룹끼리는 대결할 수 없어요');
    if (b0.mode === 'challenge' && !dto.challengeId)
      throw apiError('VALIDATION', '챌린지 대결이라 우리 팀 챌린지를 골라 주세요');
    if (b0.mode === 'avg' && dto.challengeId) throw apiError('VALIDATION', '평균 대결에서는 챌린지를 고르지 않아요');
    if (dto.challengeId && !(await this.challenges.groupChallengeName(dto.groupId, dto.challengeId)))
      throw apiError('NOT_FOUND', '그 그룹 챌린지가 아니에요');
    await this.db.transaction(async (em) => {
      // 두 그룹을 id 순서로 잠근다(교차 수락 교착 방지)
      for (const id of [b0.groupA, dto.groupId].sort()) await this.groups.groupInfoTx(em, id, true);
      const [b] = (await em.query(
        `SELECT id, group_a FROM battles WHERE id = $1 AND status = 'invited' AND stopped_at IS NULL FOR UPDATE`,
        [b0.id],
      )) as { id: string; group_a: string }[];
      if (!b) throw apiError('NOT_FOUND', '끝난 초대예요');
      const a = await this.groups.groupInfoTx(em, b.group_a);
      if (!a) throw apiError('NOT_FOUND', '끝난 초대예요');
      const g = await this.ownedTx(em, me.id, dto.groupId);
      if (g.memberCount < 2) throw apiError('GROUP_TOO_SMALL', '대결은 2명 이상인 그룹부터예요');
      await this.assertFree(em, dto.groupId);
      await em.query(
        `UPDATE battles SET group_b = $2, challenge_b = $3, week_start = $4::date, status = 'accepted', invite_code = NULL WHERE id = $1`,
        [b.id, dto.groupId, dto.challengeId ?? null, addDays(kstWeekStart(now), 7)],
      );
    });
    return this.dtoFor(me.id, b0.id, dto.groupId);
  }

  // 그만두기 — 양쪽 그룹 주인 누구나. 이번 주까지(다음 주 줄은 #43 크론이 안 만듦). 초대 중이면 초대가 끝남. 멱등.
  async stop(me: Requester, battleId: string, now = new Date()): Promise<void> {
    const [b] = (await this.db.query('SELECT group_a, group_b FROM battles WHERE id = $1', [battleId])) as {
      group_a: string;
      group_b: string | null;
    }[];
    if (!b) throw apiError('NOT_FOUND');
    const mine = await this.groups.myGroupIds(me.id);
    const side = [b.group_a, b.group_b].find((g) => g && mine.includes(g));
    if (!side) throw apiError('NOT_FOUND');
    const g = await this.groups.groupInfoTx(this.db.manager, side);
    if (g?.ownerId !== me.id) throw apiError('FORBIDDEN', '대결은 그룹 주인이 그만둬요');
    await this.db.query('UPDATE battles SET stopped_at = $2, invite_code = NULL WHERE id = $1 AND stopped_at IS NULL', [
      battleId,
      now,
    ]);
  }

  private async invited(rawCode: string): Promise<Battle> {
    const code = rawCode.toUpperCase();
    if (!/^[A-Z2-7]{12}$/.test(code)) throw apiError('NOT_FOUND', '끝난 초대예요');
    const b = await this.db.getRepository(Battle).findOneBy({ inviteCode: code, status: 'invited' });
    if (!b || b.stoppedAt) throw apiError('NOT_FOUND', '끝난 초대예요');
    return b;
  }

  // 내가 주인인 열린 그룹(멤버가 아니면 404, 주인이 아니면 403)
  private async ownedTx(em: EntityManager, userId: string, groupId: string) {
    const g = await this.groups.groupInfoTx(em, groupId, true);
    if (!g || !(await this.groups.myGroupIds(userId)).includes(groupId)) throw apiError('NOT_FOUND');
    if (g.ownerId !== userId) throw apiError('FORBIDDEN', '대결은 그룹 주인이 정해요');
    return g;
  }

  private async assertFree(em: EntityManager, groupId: string): Promise<void> {
    const busy = (await em.query(`SELECT 1 FROM battles WHERE (group_a = $1 OR group_b = $1) AND ${LIVE} LIMIT 1`, [
      groupId,
    ])) as unknown[];
    if (busy.length) throw apiError('BATTLE_ACTIVE');
  }

  private async dtoFor(userId: string, battleId: string, myGroupId: string): Promise<BattleDto> {
    const b = await this.db.getRepository(Battle).findOneByOrFail({ id: battleId });
    const mineA = b.groupA === myGroupId;
    const otherId = mineA ? b.groupB : b.groupA;
    const other = otherId ? await this.groups.groupInfoTx(this.db.manager, otherId) : null;
    const me = await this.groups.groupInfoTx(this.db.manager, myGroupId);
    const myCh = mineA ? b.challengeA : b.challengeB;
    const theirCh = mineA ? b.challengeB : b.challengeA;
    return {
      id: b.id,
      status: b.status,
      mode: b.mode,
      weekStart: b.weekStart,
      opponent: other ? { name: other.name, memberCount: other.memberCount } : null,
      myChallengeName: myCh ? await this.challenges.groupChallengeName(myGroupId, myCh) : null,
      theirChallengeName: theirCh && otherId ? await this.challenges.groupChallengeName(otherId, theirCh) : null,
      inviteCode: mineA && b.status === 'invited' && !b.stoppedAt ? b.inviteCode : null,
      stopped: b.stoppedAt !== null,
      canStop: me?.ownerId === userId && !b.stoppedAt,
    };
  }

  private async withFreshCode<T>(run: (code: string) => Promise<T>): Promise<T> {
    for (let i = 0; ; i++) {
      try {
        return await run([...randomBytes(12)].map((x) => B32[x & 31]).join(''));
      } catch (e) {
        const dup =
          e instanceof QueryFailedError &&
          (e.driverError as { constraint?: string })?.constraint === 'uq_battles_invite_code';
        if (!dup || i >= 2) throw e;
      }
    }
  }
}
