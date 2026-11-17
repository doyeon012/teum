import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';
import { ChallengesService, type Requester } from '../challenges/challenges.service.js';
import { apiError } from '../common/errors.js';
import { addDays, kstMidnight, kstWeekStart } from '../common/kst.js';
import { GroupsService } from '../groups/groups.service.js';
import { Battle } from './battle.entity.js';
import { memberRate, outcome, seasonTable, teamScore, type MemberScore } from './battle-score.js';
import { currentMonth } from '../monthly-goals/month.js';
import type {
  AcceptBattleDto,
  BattleDto,
  BattleInvitePreviewDto,
  BattleResultDto,
  CreateBattleDto,
  SeasonDto,
} from './battles.dto.js';
import { achievedRate, msRange, progressOf, type Rec } from '../review/aggregate.js';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
// 살아 있는 대결 — 그만두지 않았고 초대 중·수락. 한쪽 그룹이 닫혔으면(마지막 사람이 나감) 죽은 것으로 — 남은 그룹이 묶이지 않게
// 시작 전에 그만둔 대결(수락 뒤 그 주 월요일 00:00 KST 전에 stop) — 열리지 않은 것. 점수·시즌·회고에서 빠지고 확정 때 점수 없이 done(#124)
const VOID = `(stopped_at IS NOT NULL AND stopped_at < (week_start::timestamp AT TIME ZONE 'Asia/Seoul'))`;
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
    if (dto.mode === 'avg' && dto.challengeId) throw apiError('VALIDATION', '평균 모드는 챌린지 선택 없음');
    if (dto.challengeId && !(await this.challenges.groupChallengeName(groupId, dto.challengeId)))
      throw apiError('NOT_FOUND', '그 그룹 챌린지가 아니에요');
    const id = await this.withFreshCode((code) =>
      this.db.transaction(async (em) => {
        const g = await this.ownedTx(em, me.id, groupId);
        if (g.memberCount < 2) throw apiError('GROUP_TOO_SMALL', '대결은 2명 이상인 그룹부터');
        if (dto.mode === 'avg' && !(await this.hasWeekChallenge(me.id, groupId))) throw apiError('NO_GROUP_CHALLENGE');
        await this.assertFree(em, groupId);
        const saved = await em.getRepository(Battle).save({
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
          AND ((${LIVE}) OR (status = 'accepted' AND week_start >= $2::date AND NOT (${VOID} AND week_start = $2::date)))
        ORDER BY created_at DESC LIMIT 1`,
      [groupId, kstWeekStart(now)],
    )) as { id: string }[];
    return row ? this.dtoFor(me.id, row.id, groupId) : null;
  }

  async preview(me: Requester, rawCode: string): Promise<BattleInvitePreviewDto> {
    const b = await this.invited(rawCode);
    const a = await this.groups.groupInfoTx(this.db.manager, b.groupA);
    if (!a) throw apiError('NOT_FOUND', '끝난 초대');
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
          ? '초대한 그룹'
          : g.memberCount < 2
            ? '멤버가 2명 이상이어야 함'
            : busy
              ? '이미 대결 중'
              : b.mode === 'avg' && !(await this.hasWeekChallenge(me.id, id))
                ? '그룹 챌린지 없음'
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
    if (dto.groupId === b0.groupA) throw apiError('VALIDATION', '초대한 그룹끼리는 대결할 수 없음');
    if (b0.mode === 'challenge' && !dto.challengeId) throw apiError('VALIDATION', '챌린지 대결 · 우리 팀 챌린지 선택');
    if (b0.mode === 'avg' && dto.challengeId) throw apiError('VALIDATION', '평균 대결은 챌린지 선택 없음');
    if (dto.challengeId && !(await this.challenges.groupChallengeName(dto.groupId, dto.challengeId)))
      throw apiError('NOT_FOUND', '그 그룹 챌린지가 아니에요');
    await this.db.transaction(async (em) => {
      // 두 그룹을 id 순서로 잠근다(교차 수락 교착 방지)
      for (const id of [b0.groupA, dto.groupId].sort()) await this.groups.groupInfoTx(em, id, true);
      const [b] = (await em.query(
        `SELECT id, group_a FROM battles WHERE id = $1 AND status = 'invited' AND stopped_at IS NULL FOR UPDATE`,
        [b0.id],
      )) as { id: string; group_a: string }[];
      if (!b) throw apiError('NOT_FOUND', '끝난 초대');
      const a = await this.groups.groupInfoTx(em, b.group_a);
      if (!a) throw apiError('NOT_FOUND', '끝난 초대');
      // 초대한 뒤 그쪽이 1명으로 줄었거나 지정 챌린지가 끝났으면 성립 안 함 — canContinue 와 같은 조건을 수락 때도(#124)
      if (a.memberCount < 2) throw apiError('GROUP_TOO_SMALL', '초대한 그룹이 1명이 돼서 대결할 수 없음');
      if (
        b0.mode === 'challenge' &&
        !(b0.challengeA && (await this.challenges.groupChallengeName(b.group_a, b0.challengeA)))
      )
        throw apiError('NOT_FOUND', '끝난 초대');
      const g = await this.ownedTx(em, me.id, dto.groupId);
      if (g.memberCount < 2) throw apiError('GROUP_TOO_SMALL', '대결은 2명 이상인 그룹부터');
      // 평균 대결 점수는 주 그룹 챌린지로만 — 한쪽이라도 없으면 매주 비김이라 성립 안 함(11-17 #165)
      if (b0.mode === 'avg' && !(await this.hasWeekChallenge(me.id, dto.groupId))) throw apiError('NO_GROUP_CHALLENGE');
      if (b0.mode === 'avg' && !(await this.hasWeekChallenge(me.id, b.group_a)))
        throw apiError('NO_GROUP_CHALLENGE', '초대한 그룹에 주 그룹 챌린지가 없어 대결할 수 없음');
      await this.assertFree(em, dto.groupId);
      await em.query(
        `UPDATE battles SET group_b = $2, challenge_b = $3, week_start = $4::date, status = 'accepted', invite_code = NULL WHERE id = $1`,
        [b.id, dto.groupId, dto.challengeId ?? null, addDays(kstWeekStart(now), 7)],
      );
    });
    return this.dtoFor(me.id, b0.id, dto.groupId);
  }

  // 평균 대결 점수 재료(#43 finalize 는 c.period = 'week' 만 셈) — 끝내지 않은 주 그룹 챌린지가 하나라도 있는지(11-17 #165)
  private async hasWeekChallenge(userId: string, groupId: string): Promise<boolean> {
    return (await this.challenges.groupChallenges(userId, [groupId])).some((c) => c.period === 'week');
  }

  // 그만두기 — 양쪽 그룹 주인 누구나. 이번 주까지(다음 주 줄은 #43 크론이 안 만듦). 초대 중이면 초대가 끝남. 멱등.
  async stop(me: Requester, battleId: string, now = new Date()): Promise<void> {
    const [b] = (await this.db.query('SELECT group_a, group_b FROM battles WHERE id = $1', [battleId])) as {
      group_a: string;
      group_b: string | null;
    }[];
    if (!b) throw apiError('NOT_FOUND');
    const mine = await this.groups.myGroupIds(me.id);
    const sides = [b.group_a, b.group_b].filter((g): g is string => !!g && mine.includes(g));
    if (!sides.length) throw apiError('NOT_FOUND');
    // 두 그룹에 다 있으면(한쪽 주인 + 다른 쪽 멤버) 주인인 쪽이 하나라도 있으면 됨(#124)
    const infos = await Promise.all(sides.map((s) => this.groups.groupInfoTx(this.db.manager, s)));
    if (!infos.some((g) => g?.ownerId === me.id)) throw apiError('FORBIDDEN', '대결은 그룹 주인이 그만둬요');
    await this.db.query('UPDATE battles SET stopped_at = $2, invite_code = NULL WHERE id = $1 AND stopped_at IS NULL', [
      battleId,
      now,
    ]);
  }

  // 확정 크론(#43, review FinalizeService 가 주·기간 확정 뒤 부름). 마감이 지난 주(week_start <= lastWeek)의 수락된 대결을 주 오름차순으로:
  // 팀원 확정 달성률로 점수 → status done → 그만두지 않았으면 같은 조합으로 다음 주 줄(두 그룹 열림·2명 이상·지정 챌린지 살아 있을 때만, 유니크로 한 번만).
  // 그 주 대결 챌린지의 기간 목표가 아직 확정 전이면(크론 실패 등) 건너뛰고 다음 실행이 마저 — 점수가 반쪽으로 굳지 않게.
  async finalizeWeek(lastWeek: string, now = new Date()): Promise<number> {
    const rows = await this.db
      .getRepository(Battle)
      .find({ where: { status: 'accepted' }, order: { weekStart: 'ASC' } });
    let done = 0;
    for (const b of rows) {
      if (!b.weekStart || b.weekStart > lastWeek || !b.groupB) continue;
      if (b.stoppedAt && b.stoppedAt < kstMidnight(b.weekStart)) {
        // 시작 전에 그만둔 대결 — 점수 없이 닫음(같은 주에 새로 수락한 대결과 두 번 세지 않게, #124)
        await this.db.query(
          `UPDATE battles SET status = 'done', finalized_at = $2 WHERE id = $1 AND finalized_at IS NULL`,
          [b.id, now],
        );
        continue;
      }
      const a = await this.teamMembers(
        this.db.manager,
        b.groupA,
        b.mode === 'challenge' ? b.challengeA : null,
        b.weekStart,
        null,
        'final',
      );
      const z = await this.teamMembers(
        this.db.manager,
        b.groupB,
        b.mode === 'challenge' ? b.challengeB : null,
        b.weekStart,
        null,
        'final',
      );
      if (a === 'pending' || z === 'pending') continue;
      const next = addDays(b.weekStart, 7);
      const ok = await this.db.transaction(async (em) => {
        const r = (await em.query(
          `UPDATE battles SET score_a = $2, score_b = $3, status = 'done', finalized_at = $4 WHERE id = $1 AND finalized_at IS NULL RETURNING id`,
          [b.id, toNum(teamScore(a)), toNum(teamScore(z)), now],
        )) as [unknown[], number];
        if ((Array.isArray(r[0]) ? r[0] : r).length === 0) return false; // 다른 호출이 먼저
        if (!b.stoppedAt && (await this.canContinue(em, b))) {
          await em.query(
            `INSERT INTO battles (group_a, group_b, week_start, mode, challenge_a, challenge_b, status) VALUES ($1, $2, $3, $4, $5, $6, 'accepted') ON CONFLICT DO NOTHING`,
            [b.groupA, b.groupB, next, b.mode, b.challengeA, b.challengeB],
          );
        }
        return true;
      });
      if (ok) done++;
    }
    return done;
  }

  // 월 시즌 팀 순위(#44) — 이번 달(목요일 기준) 확정된 대결로. 팀 = 우리 그룹 + 이번 달 맞붙은 그룹, 각 팀의 이번 달 확정 대결 전부로 승패.
  // 그룹 멤버 확인은 current() 가 먼저(컨트롤러가 같이 부름). 대결 표만 읽어 battles 안에서 끝남(그룹 이름만 그쪽 조회).
  async season(groupId: string, now = new Date()): Promise<SeasonDto | null> {
    const month = currentMonth(now);
    const inMonth = `status = 'done' AND NOT ${VOID} AND to_char(week_start + 3, 'YYYY-MM') = $1`;
    const mine = (await this.db.query(
      `SELECT group_a, group_b FROM battles WHERE ${inMonth} AND (group_a = $2 OR group_b = $2)`,
      [month, groupId],
    )) as {
      group_a: string;
      group_b: string;
    }[];
    if (mine.length === 0) return null;
    const teams = [...new Set([groupId, ...mine.map((r) => (r.group_a === groupId ? r.group_b : r.group_a))])];
    const games = (await this.db.query(
      `SELECT group_a AS a, group_b AS b, score_a, score_b FROM battles WHERE ${inMonth} AND (group_a = ANY($2::uuid[]) OR group_b = ANY($2::uuid[]))`,
      [month, teams],
    )) as { a: string; b: string; score_a: string | null; score_b: string | null }[];
    const table = seasonTable(
      games.map((g) => ({
        a: g.a,
        b: g.b,
        scoreA: g.score_a === null ? null : Number(g.score_a),
        scoreB: g.score_b === null ? null : Number(g.score_b),
      })),
      teams,
    );
    const names = new Map<string, string>();
    for (const t of teams) names.set(t, (await this.groups.groupInfoTx(this.db.manager, t))?.name ?? '닫힌 그룹');
    return {
      month,
      teams: table.map((r) => ({
        rank: r.rank,
        name: names.get(r.groupId) as string,
        wins: r.wins,
        losses: r.losses,
        draws: r.draws,
        isMine: r.groupId === groupId,
      })),
    };
  }

  // 회고(15번) 팀 결과 — 그 주 내 그룹의 대결(있으면). 확정 뒤엔 저장 점수, 전엔 계산(집계 중)
  async resultFor(userId: string, weekStart: string): Promise<BattleResultDto | null> {
    const mine = await this.groups.myGroupIds(userId);
    if (mine.length === 0) return null;
    const [row] = (await this.db.query(
      `SELECT id FROM battles WHERE week_start = $1 AND status IN ('accepted', 'done') AND NOT ${VOID} AND (group_a = ANY($2::uuid[]) OR group_b = ANY($2::uuid[])) ORDER BY created_at LIMIT 1`,
      [weekStart, mine],
    )) as { id: string }[];
    if (!row) return null;
    const b = await this.db.getRepository(Battle).findOneByOrFail({ id: row.id });
    return this.resultOf(userId, b, mine.includes(b.groupA) ? b.groupA : (b.groupB as string));
  }

  // 대결 한 줄의 결과(우리 쪽에서 본). 확정이면 저장값, 아니면 지금 기록으로(집계 중)
  private async resultOf(userId: string, b: Battle, myGroupId: string): Promise<BattleResultDto> {
    const mineA = b.groupA === myGroupId;
    const otherId = (mineA ? b.groupB : b.groupA) as string;
    const other = await this.groups.groupInfoTx(this.db.manager, otherId);
    if (b.finalizedAt) {
      const num = (x: string | null) => (x === null ? null : Number(x));
      const myS = num(mineA ? b.scoreA : b.scoreB);
      const theirS = num(mineA ? b.scoreB : b.scoreA);
      return {
        weekStart: b.weekStart as string,
        opponentName: other?.name ?? '닫힌 그룹',
        myScore: myS,
        theirScore: theirS,
        result: outcome(myS, theirS),
        finalized: true,
      };
    }
    const my = await this.teamMembers(
      this.db.manager,
      myGroupId,
      mineA ? b.challengeA : b.challengeB,
      b.weekStart as string,
      userId,
      'live',
    );
    const their = await this.teamMembers(
      this.db.manager,
      otherId,
      mineA ? b.challengeB : b.challengeA,
      b.weekStart as string,
      null,
      'live',
    );
    const myS = my === 'pending' ? null : teamScore(my);
    const theirS = their === 'pending' ? null : teamScore(their);
    return {
      weekStart: b.weekStart as string,
      opponentName: other?.name ?? '닫힌 그룹',
      myScore: myS,
      theirScore: theirS,
      result: outcome(myS, theirS),
      finalized: false,
    };
  }

  // 한 팀의 그 주 팀원 달성률(#43). 집계라 challenge_members·member_periods·records·user_weeks·group_members 를 읽기 전용 SQL 로(코드설계 2-1 예외 — groups 진행률과 같은 방식).
  // 팀원 = 지금 그 그룹 멤버(탈퇴 안 함). 챌린지 = 지정 하나 또는 그 그룹의 주 챌린지 전부(끝낸 것 포함 — 그 주엔 했으니). 계산은 aggregate.ts·battle-score.ts.
  // final: 저장된 확정 달성률만(하나라도 확정 전이면 'pending'), live: 마감 전 기록으로 계산.
  private async teamMembers(
    em: EntityManager,
    groupId: string,
    challengeId: string | null,
    weekStart: string,
    meId: string | null,
    how: 'final' | 'live',
  ): Promise<MemberScore[] | 'pending'> {
    const members = (await em.query(
      `SELECT gm.user_id, u.nickname FROM group_members gm JOIN users u ON u.id = gm.user_id AND u.deleted_at IS NULL WHERE gm.group_id = $1 AND gm.left_at IS NULL`,
      [groupId],
    )) as { user_id: string; nickname: string }[];
    const periods = (await em.query(
      `SELECT cm.user_id, cm.id AS member_id, p.target, p.min_session_minutes, p.achieved_rate, p.finalized_at, c.measure, c.is_habit
         FROM challenges c JOIN challenge_members cm ON cm.challenge_id = c.id
         JOIN member_periods p ON p.member_id = cm.id AND p.period_start = $2::date
        WHERE c.group_id = $1 AND c.period = 'week' AND ($3::uuid IS NULL OR c.id = $3) AND cm.left_at IS NULL`, // 나갔다 챌린지 없이 다시 들어온 사람의 옛 기간은 빼고 — 그룹 진행률과 같게(#124)
      [groupId, weekStart, challengeId],
    )) as {
      user_id: string;
      member_id: string;
      target: number;
      min_session_minutes: number | null;
      achieved_rate: string | null;
      finalized_at: Date | null;
      measure: 'time' | 'count' | 'count_min';
      is_habit: boolean;
    }[];
    const resting = new Set(
      (
        (await em.query(
          `SELECT user_id FROM user_weeks WHERE week_start = $1 AND is_rest AND user_id = ANY($2::uuid[])`,
          [weekStart, members.map((m) => m.user_id)],
        )) as { user_id: string }[]
      ).map((r) => r.user_id),
    );
    const mine = periods.filter((p) => members.some((m) => m.user_id === p.user_id));
    if (how === 'final' && mine.some((p) => !p.finalized_at && !resting.has(p.user_id))) return 'pending';
    let recs: { member_id: string; started_at: Date; ended_at: Date; qty: number }[] = [];
    const range = msRange(weekStart, addDays(weekStart, 6));
    if (how === 'live' && mine.length) {
      recs = (await em.query(
        `SELECT member_id, started_at, ended_at, qty FROM records WHERE member_id = ANY($1::uuid[]) AND deleted_at IS NULL AND ended_at IS NOT NULL AND ended_at >= $2 AND started_at < $3`,
        [mine.map((p) => p.member_id), new Date(range.startMs), new Date(range.endMs)],
      )) as typeof recs;
    }
    return members
      .map((m): MemberScore => {
        if (resting.has(m.user_id)) return { userId: m.user_id, nickname: m.nickname, state: 'rest', rate: null };
        const rates = mine
          .filter((p) => p.user_id === m.user_id)
          .map((p) => {
            if (how === 'final') return p.achieved_rate === null ? null : Number(p.achieved_rate);
            const rs: Rec[] = recs
              .filter((r) => r.member_id === p.member_id)
              .map((r) => ({ startedAt: r.started_at, endedAt: r.ended_at, qty: r.qty }));
            return achievedRate(progressOf(p.measure, p.is_habit, p.min_session_minutes, rs, range), p.target);
          });
        const rate = memberRate(rates);
        return { userId: m.user_id, nickname: m.nickname, state: rate === null ? 'noTarget' : 'ok', rate };
      })
      .sort((x, y) => x.nickname.localeCompare(y.nickname, 'ko')); // 팀 안에서 줄 세우지 않음 — 이름순
  }

  // 다음 주로 이어도 되는지 — 두 그룹 열림·2명 이상, 지정 챌린지는 끝나지 않음
  private async canContinue(em: EntityManager, b: Battle): Promise<boolean> {
    for (const id of [b.groupA, b.groupB as string]) {
      const g = await this.groups.groupInfoTx(em, id);
      if (!g || g.memberCount < 2) return false;
    }
    if (b.mode === 'challenge') {
      for (const [gid, cid] of [
        [b.groupA, b.challengeA],
        [b.groupB, b.challengeB],
      ] as [string, string | null][]) {
        if (!cid || !(await this.challenges.groupChallengeName(gid, cid))) return false;
      }
    }
    return true;
  }

  private async invited(rawCode: string): Promise<Battle> {
    const code = rawCode.toUpperCase();
    if (!/^[A-Z2-7]{12}$/.test(code)) throw apiError('NOT_FOUND', '끝난 초대');
    const b = await this.db.getRepository(Battle).findOneBy({ inviteCode: code, status: 'invited' });
    if (!b || b.stoppedAt) throw apiError('NOT_FOUND', '끝난 초대');
    return b;
  }

  // 내가 주인인 열린 그룹(멤버가 아니면 404, 주인이 아니면 403)
  private async ownedTx(em: EntityManager, userId: string, groupId: string) {
    const g = await this.groups.groupInfoTx(em, groupId, true);
    if (!g || !(await this.groups.myGroupIds(userId)).includes(groupId)) throw apiError('NOT_FOUND');
    if (g.ownerId !== userId) throw apiError('FORBIDDEN', '대결은 그룹 주인만');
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
      ...(await this.scoresFor(userId, b, myGroupId)),
    };
  }

  // 대결 칸 숫자(#43): 그 주가 왔으면 집계 중 점수 + 우리 팀원 진행(상대 팀은 점수·인원만), 그리고 우리 그룹의 지난 결과 하나
  private async scoresFor(
    userId: string,
    b: Battle,
    myGroupId: string,
  ): Promise<Pick<BattleDto, 'live' | 'lastResult'>> {
    let live: BattleDto['live'] = null;
    if (b.status === 'accepted' && b.weekStart && b.weekStart <= kstWeekStart(new Date())) {
      const r = await this.resultOf(userId, b, myGroupId);
      const team = await this.teamMembers(
        this.db.manager,
        myGroupId,
        b.groupA === myGroupId ? b.challengeA : b.challengeB,
        b.weekStart,
        userId,
        'live',
      );
      live = {
        myScore: r.myScore,
        theirScore: r.theirScore,
        members:
          team === 'pending'
            ? []
            : team.map((m) => ({
                nickname: m.nickname,
                isMe: m.userId === userId,
                state: m.state,
                rate: m.rate === null ? null : Math.floor(m.rate * 100 + 1e-9) / 100,
              })),
      };
    }
    const [last] = (await this.db.query(
      `SELECT id FROM battles WHERE status = 'done' AND NOT ${VOID} AND (group_a = $1 OR group_b = $1) ORDER BY week_start DESC LIMIT 1`,
      [myGroupId],
    )) as { id: string }[];
    const lastB = last ? await this.db.getRepository(Battle).findOneByOrFail({ id: last.id }) : null;
    return { live, lastResult: lastB ? await this.resultOf(userId, lastB, myGroupId) : null };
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

function toNum(x: number | null): string | null {
  return x === null ? null : x.toFixed(4);
}
