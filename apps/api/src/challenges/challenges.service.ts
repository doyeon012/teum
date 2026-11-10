import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, IsNull } from 'typeorm';
import { CategoriesService } from '../categories/categories.service.js';
import { apiError } from '../common/errors.js';
import { addDays, kstDate } from '../common/kst.js';
import { WeeksService } from '../weeks/weeks.service.js';
import { MonthlyGoalsService } from '../monthly-goals/monthly-goals.service.js';
import { suggest } from './suggestions.js';
import { monthOfWeek } from '../monthly-goals/month.js';
import { ChallengeMember } from './challenge-member.entity.js';
import { Challenge, type Measure, type Period } from './challenge.entity.js';
import {
  type ChallengeCardDto,
  type ChallengeDto,
  type ChallengeResultDto,
  type ChallengesWeekDto,
  type PendingChallengeDto,
  type CreateChallengeDto,
  type JoinChallengeDto,
  type PeriodTargetDto,
  type SetTargetDto,
  type SuggestionDto,
  TARGET_MAX,
  type UpdateChallengeDto,
  type WarningDto,
} from './challenges.dto.js';
import { MemberPeriod } from './member-period.entity.js';
import { Category } from '../categories/category.entity.js';
import { Group } from '../groups/group.entity.js';
import {
  currentPeriod,
  daysIn,
  gapUse,
  isCurrentOrNextWeek,
  parsePeriodStart,
  periodForWeek,
  periodGap,
  periodOf,
  type PeriodRange,
} from './period.js';

// 요청한 사람의 설정 중 틈 계산에 필요한 것(AuthGuard 가 users 행을 이미 읽어 둠).
export type Requester = { id: string; mealsAsGap: boolean; types?: string[] | null };

// groups 모듈에 넘기는 그룹 챌린지 한 줄 — 참여 화면이 목표 칸(분·회·1회 최소)을 고르려고 측정·기간·습관도.
export type GroupChallenge = {
  id: string;
  groupId: string;
  name: string;
  measure: Measure;
  period: Period;
  isHabit: boolean;
  repeats: boolean;
  joined: boolean;
};

// 참여 1단계 결과(planJoin → applyJoin). 트랜잭션 밖에서 읽어 둔 것.
export type JoinPlan = {
  userId: string;
  challenge: Challenge;
  target: number;
  minSession: number | null;
  range: PeriodRange;
  gap: number | null;
};
const JOIN_NOT_FOUND = '그 챌린지를 찾을 수 없어요'; // 없음·끝남·혼자·남의 그룹 — 어느 경우인지 알리지 않게 한 문구

// 측정 방식에 맞는 목표인지. 횟수+최소만 1회 최소를 받고, 나머지는 받지 않는다(조용히 버리지 않고 400 — 폰 버그를 바로 드러내게).
function checkTarget(
  measure: Measure,
  isHabit: boolean,
  target: number,
  minSessionMinutes: number | null | undefined,
): number | null {
  if (target < 1 && !isHabit) throw apiError('VALIDATION', '목표는 1 이상이어야 해요'); // 0 은 습관만(틈 0분)
  if (measure === 'count_min') {
    if (minSessionMinutes == null) throw apiError('VALIDATION', '횟수+최소는 1회 최소 시간이 필요해요');
  } else if (minSessionMinutes != null) {
    throw apiError('VALIDATION', '1회 최소 시간은 횟수+최소에서만 써요');
  }
  if (measure !== 'time' && target > TARGET_MAX.count)
    throw apiError('VALIDATION', `횟수는 ${TARGET_MAX.count}회까지예요`);
  return measure === 'count_min' ? (minSessionMinutes as number) : null;
}

@Injectable()
export class ChallengesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly weeks: WeeksService,
    private readonly monthlyGoals: MonthlyGoalsService,
    private readonly categories: CategoriesService,
  ) {}

  // 만들기 + 내 참여 + 이번 기간 목표. 한 트랜잭션. 틈보다 큰 목표는 막지 않고 OVER_GAP 으로 알려만 준다(이슈 '지킬 것').
  // 그룹 챌린지(#38)는 그 그룹 멤버만 만든다. 만든 사람도 참여 행 하나 — 다른 멤버는 join() 으로 들어온다.
  async create(me: Requester, dto: CreateChallengeDto, now = new Date()): Promise<ChallengeResultDto> {
    const minSession = checkTarget(dto.measure, dto.isHabit ?? false, dto.target, dto.minSessionMinutes);
    const scope = dto.scope ?? 'solo';
    if (scope === 'group' && !dto.groupId) throw apiError('VALIDATION', '그룹 챌린지는 groupId 가 필요해요');
    if (scope === 'solo' && dto.groupId) throw apiError('VALIDATION', 'groupId 는 그룹 챌린지에서만 써요');
    if (dto.groupId) await this.checkGroupMember(this.db.manager, me.id, dto.groupId);
    await this.checkCategory(me.id, dto.categoryId ?? null);
    const range = currentPeriod(dto.period, now);
    if (dto.monthlyGoalId) await this.checkGoal(me.id, dto.monthlyGoalId, dto.period, range.start);
    const gap = await this.gapFor(me, dto.period, range, now); // 새 행과 무관하니 트랜잭션 앞에서 — 여기서 실패해도 챌린지가 반만 생기지 않게(리뷰 10-25)
    const { challenge, period } = await this.db.transaction(async (em) => {
      // 앞의 확인은 빠른 404 용. 같은 사람이 동시에 나가면 그 사이 멤버가 아닐 수 있어 그룹 행을 잡고 다시 본다(리뷰 11-02 #41)
      if (dto.groupId) await this.checkGroupMember(em, me.id, dto.groupId, undefined, true);
      const challenge = await em.getRepository(Challenge).save(
        em.getRepository(Challenge).create({
          ownerId: me.id,
          name: dto.name,
          categoryId: dto.categoryId ?? null,
          measure: dto.measure,
          period: dto.period,
          repeats: dto.repeats,
          scope,
          groupId: dto.groupId ?? null,
          isHabit: dto.isHabit ?? false,
          whenHint: dto.whenHint ?? null,
        }),
      );
      const member = await em
        .getRepository(ChallengeMember)
        .save(em.getRepository(ChallengeMember).create({ challengeId: challenge.id, userId: me.id }));
      const period = await em.getRepository(MemberPeriod).save(
        em.getRepository(MemberPeriod).create({
          memberId: member.id,
          periodStart: range.start,
          periodEnd: range.end,
          target: dto.target,
          minSessionMinutes: minSession,
          monthlyGoalId: dto.monthlyGoalId ?? null,
        }),
      );
      return { challenge, period };
    });
    return result(challenge, period, gap, me.id);
  }

  // 8번 정하기 화면 한 장. 그 주 내 챌린지 카드 + 쓰기로 한 틈 + 이어하기 대기 + 첫 주 여부.
  // 틈은 weeks 가 그 주 행을 만들며 계산(6번과 같은 숫자). 달 챌린지는 그 주가 속한 달(목요일 기준, period.ts)의 목표를 보여 준다.
  async week(me: Requester, weekStart: string, now = new Date()): Promise<ChallengesWeekDto> {
    const weekRange = periodOf('week', weekStart);
    const monthRange = periodForWeek('month', weekStart);
    const rows = await this.db
      .getRepository(Challenge)
      .createQueryBuilder('c')
      .innerJoin(ChallengeMember, 'm', 'm.challenge_id = c.id AND m.user_id = :userId AND m.left_at IS NULL', {
        userId: me.id,
      })
      .leftJoin(Category, 'cat', 'cat.id = c.category_id')
      .leftJoin(Group, 'g', 'g.id = c.group_id')
      .leftJoin(
        MemberPeriod,
        'p',
        'p.member_id = m.id AND p.period_start = CASE WHEN c.period = :week THEN :weekStart::date ELSE :monthStart::date END',
        {
          week: 'week',
          weekStart,
          monthStart: monthRange.start,
        },
      )
      // 지난 기간 중 가장 최근 것(이어하기 대기용)
      .leftJoin(
        (qb) =>
          qb
            .select('lp.member_id', 'member_id')
            .addSelect('lp.target', 'target')
            .addSelect('lp.min_session_minutes', 'min_session_minutes')
            .addSelect('lp.outcome', 'outcome')
            .addSelect('lp.period_start', 'period_start')
            .addSelect('lp.period_end::text', 'period_end')
            .addSelect('lp.achieved_rate', 'achieved_rate')
            .from(MemberPeriod, 'lp')
            .where('lp.period_end < :weekStart', { weekStart }) // 그 주 전에 끝난 기간만(달 챌린지의 이번 달은 지난 기간이 아님)
            .andWhere('lp.member_id IN (SELECT id FROM challenge_members WHERE user_id = :userId)', { userId: me.id }) // 내 것만 훑게(리뷰 10-25)
            .distinctOn(['lp.member_id'])
            .orderBy('lp.member_id')
            .addOrderBy('lp.period_start', 'DESC'),
        'last',
        'last.member_id = m.id',
      )
      .where('c.archived_at IS NULL') // 내 것 = 위 참여 조인(나가지 않은 참여). 만든 사람 기준이 아님 — 그룹 챌린지는 남이 만들어도 내 카드(#38)
      .orderBy('c.created_at', 'ASC')
      .select('c')
      .addSelect('cat.name', 'category_name')
      .addSelect('g.name', 'group_name')
      .addSelect('p.period_start::text', 'p_start') // date 는 raw 로 읽으면 Date 가 되어 문자열로
      .addSelect('p.period_end::text', 'p_end')
      .addSelect('p.target', 'p_target')
      .addSelect('p.min_session_minutes', 'p_min')
      .addSelect('p.finalized_at', 'p_finalized')
      .addSelect('p.original_target', 'p_original')
      .addSelect('p.gap_at_adjust', 'p_gap_adjust')
      .addSelect('p.monthly_goal_id', 'p_goal')
      .addSelect('last.target', 'last_target')
      .addSelect('last.min_session_minutes', 'last_min')
      .addSelect('last.outcome', 'last_outcome')
      .addSelect('last.period_end', 'last_end')
      .addSelect('last.achieved_rate', 'last_rate')
      // 재는 법 잠김(#165) — update() 의 검사와 같은 조건(멤버 누구든). 내 카드 몇 개라 EXISTS 두 번이면 충분
      .addSelect(
        `(c.scope = 'group'
          OR EXISTS (SELECT 1 FROM challenge_members cm JOIN records r ON r.member_id = cm.id
                      WHERE cm.challenge_id = c.id AND r.deleted_at IS NULL)
          OR EXISTS (SELECT 1 FROM challenge_members cm JOIN member_periods mp ON mp.member_id = cm.id
                      WHERE cm.challenge_id = c.id AND mp.finalized_at IS NOT NULL))`,
        'measure_locked',
      )
      .getRawAndEntities();

    const monthDays = daysIn(monthRange);
    const cards: ChallengeCardDto[] = [];
    const pending: PendingChallengeDto[] = [];
    rows.entities.forEach((c, i) => {
      const r = rows.raw[i] as Record<string, unknown>;
      const myPeriod: PeriodTargetDto | null =
        r.p_start != null
          ? {
              periodStart: r.p_start as string,
              periodEnd: r.p_end as string,
              target: r.p_target as number,
              minSessionMinutes: (r.p_min as number | null) ?? null,
              finalizedAt: (r.p_finalized as Date | null) ?? null,
              originalTarget: (r.p_original as number | null) ?? null,
              gapAtAdjust: (r.p_gap_adjust as number | null) ?? null,
              monthlyGoalId: (r.p_goal as string | null) ?? null,
            }
          : null;
      const use = myPeriod ? gapUse(c.measure, c.isHabit, myPeriod.target, myPeriod.minSessionMinutes) : 0;
      cards.push({
        ...toDto(c, myPeriod, me.id),
        categoryName: (r.category_name as string | null) ?? null,
        groupName: (r.group_name as string | null) ?? null,
        weekUseMinutes: c.period === 'week' ? use : Math.round((use * 7) / monthDays),
        progress: null,
        carried: carriedOf(c.period === 'week' ? weekStart : monthRange.start, r),
        measureLocked: r.measure_locked === true,
      });
      // 이어하기 대기: 반복이고, 이번 기간 목표가 없고, 지난 기간 목표가 있을 때. 회고 '여기까지'는 못 채운 양만 안 넘긴다(챌린지 끝 아님, 리뷰 10-26)
      if (!myPeriod && c.repeats && r.last_target != null && (r.last_target as number) > 0) {
        pending.push({
          id: c.id,
          name: c.name,
          period: c.period,
          lastTarget: r.last_target as number,
          lastMinSessionMinutes: (r.last_min as number | null) ?? null,
        });
      }
    });
    const [{ n }] = (await this.db.query(
      'SELECT count(*)::int AS n FROM member_periods p JOIN challenge_members m ON m.id = p.member_id WHERE m.user_id = $1 AND p.period_end < $2',
      [me.id, weekStart],
    )) as [{ n: number }];
    const gap = await this.gapFor(me, 'week', weekRange, now);
    const usedMinutes = cards.reduce((a, c) => a + c.weekUseMinutes, 0);
    const firstWeek = n === 0;
    return {
      weekStart,
      gapMinutes: gap,
      usedMinutes,
      challenges: cards,
      pending,
      firstWeek,
      suggestion:
        firstWeek && cards.length === 0 ? null : await this.suggestionFor(me, weekStart, cards, gap, usedMinutes),
    };
  }

  // 앱 제안 1개(#35) — 계산은 suggestions.ts. 이미 있는 이름에는 대기 중(이어하기)도 넣는다(곧 들어올 것이라)
  private async suggestionFor(
    me: Requester,
    weekStart: string,
    cards: { name: string }[],
    gap: number | null,
    used: number,
  ): Promise<SuggestionDto | null> {
    const dismissed = new Set(
      (
        (await this.db.query(
          'SELECT suggestion_key FROM suggestion_dismissals WHERE user_id = $1 AND week_start = $2',
          [me.id, weekStart],
        )) as { suggestion_key: string }[]
      ).map((r) => r.suggestion_key),
    );
    const s = suggest({
      types: me.types ?? null,
      existingNames: cards.map((c) => c.name),
      dismissed,
      gapMinutes: gap,
      usedMinutes: used,
      weekStart,
    });
    if (!s) return null;
    const [cat] = (await this.db.query(
      'SELECT id, name FROM categories WHERE user_id = $1 AND parent_id IS NULL AND name = $2 AND NOT hidden',
      [me.id, s.category],
    )) as {
      id: string;
      name: string;
    }[];
    return {
      key: `suggest:${s.key}`,
      name: s.name,
      measure: s.measure,
      isHabit: s.isHabit,
      period: s.period,
      target: s.target,
      categoryId: cat?.id ?? null,
      categoryName: cat?.name ?? null,
    };
  }

  // '괜찮아요'(#35) — 이번 주만. 두 번 눌러도 204(멱등)
  async dismiss(me: Requester, key: string, weekStart: string): Promise<void> {
    await this.db.query(
      'INSERT INTO suggestion_dismissals (user_id, suggestion_key, week_start) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [me.id, key, weekStart],
    );
  }

  // 이어하기: 대기 중인 것을 지난 목표 그대로 그 기간에 깐다. 멱등(UNIQUE 가 받침). 응답은 week() 와 같음.
  async continueWeek(me: Requester, weekStart: string, now = new Date()): Promise<ChallengesWeekDto> {
    if (!isCurrentOrNextWeek(weekStart, now)) throw apiError('VALIDATION', '이어하기는 이번 주·다음 주만 할 수 있어요'); // 지난 주에 깔면 확정 안 된 기간이 생김
    const cur = await this.week(me, weekStart, now);
    if (cur.pending.length) {
      await this.db.transaction(async (em) => {
        for (const p of cur.pending) {
          const member = await em.getRepository(ChallengeMember).findOneByOrFail({ challengeId: p.id, userId: me.id });
          const range = periodForWeek(p.period, weekStart);
          await em
            .getRepository(MemberPeriod)
            .createQueryBuilder()
            .insert()
            .values({
              memberId: member.id,
              periodStart: range.start,
              periodEnd: range.end,
              target: p.lastTarget,
              minSessionMinutes: p.lastMinSessionMinutes,
            })
            .orIgnore()
            .execute();
          await inheritMonthlyGoal(em, member.id, p.period, range.start);
        }
      });
    }
    return this.week(me, weekStart, now);
  }

  // 그 주에 주 챌린지 목표 행이 있었는지(회고할 게 있는 주인지 — 오늘 화면 진입 카드).
  async hadWeek(userId: string, weekStart: string): Promise<boolean> {
    const rows = (await this.db.query(
      `SELECT 1 FROM member_periods p JOIN challenge_members m ON m.id = p.member_id JOIN challenges c ON c.id = m.challenge_id
        WHERE m.user_id = $1 AND c.period = 'week' AND p.period_start = $2 AND p.target > 0 LIMIT 1`,
      [userId, weekStart],
    )) as unknown[];
    return rows.length > 0;
  }

  // 회고 끝내기(15번)의 챌린지 몫. 그 주 내 주 챌린지마다 outcome — 안 보낸 건 stop. 확정 뒤에도 outcome 은 바꿀 수 있다(API review).
  // carry = 다음 주 행을 같은 목표로(이미 있으면 목표 0일 때만 채움). 못 채운 양을 목표에 더하지 않는다 — 매주 불어나 혼내는 구조가 돼서(10-26 결정).
  // stop = 못 채운 양을 안 넘김. 다음 주 행을 여기서 만들지 않을 뿐, 반복 챌린지는 이어하기·기록으로 그대로 이어진다(끝내기는 archive, 리뷰 10-26).
  async decideOutcomes(
    me: Requester,
    weekStart: string,
    choices: { challengeId: string; outcome: 'carry' | 'stop' }[],
  ): Promise<void> {
    const next = addDays(weekStart, 7);
    await this.db.transaction(async (em) => {
      const rows = (await em.query(
        `SELECT p.id, p.target, p.min_session_minutes, p.member_id, c.id AS challenge_id
           FROM member_periods p JOIN challenge_members m ON m.id = p.member_id AND m.user_id = $1
           JOIN challenges c ON c.id = m.challenge_id
          WHERE c.period = 'week' AND c.archived_at IS NULL AND p.period_start = $2
          FOR UPDATE OF p`,
        [me.id, weekStart],
      )) as {
        id: string;
        target: number;
        min_session_minutes: number | null;
        member_id: string;
        challenge_id: string;
      }[];
      const picked = new Map(choices.map((x) => [x.challengeId, x.outcome]));
      const known = new Set(rows.map((r) => r.challenge_id));
      if ([...picked.keys()].some((id) => !known.has(id)))
        throw apiError('VALIDATION', '그 주에 고를 수 없는 챌린지가 있어요'); // 조용히 버리지 않고 400
      const repo = em.getRepository(MemberPeriod);
      for (const r of rows) {
        const outcome = picked.get(r.challenge_id) ?? 'stop';
        await repo.update({ id: r.id }, { outcome });
        if (outcome !== 'carry') continue;
        await repo
          .createQueryBuilder()
          .insert()
          .values({
            memberId: r.member_id,
            periodStart: next,
            periodEnd: addDays(next, 6),
            target: r.target,
            minSessionMinutes: r.min_session_minutes,
          })
          .orIgnore()
          .execute();
        await repo.update(
          { memberId: r.member_id, periodStart: next, target: 0, finalizedAt: IsNull() },
          { target: r.target, minSessionMinutes: r.min_session_minutes },
        );
        await inheritMonthlyGoal(em, r.member_id, 'week', next);
      }
    });
  }

  // 이름·카테고리·언제·반복 + 재는 법(#165, 아직 안 쓴 혼자 챌린지만). 끝낸 챌린지는 404(없는 것과 같이).
  async update(me: Requester, id: string, dto: UpdateChallengeDto, now = new Date()): Promise<ChallengeDto> {
    if (
      dto.name === undefined &&
      dto.categoryId === undefined &&
      dto.whenHint === undefined &&
      dto.repeats === undefined &&
      dto.measure === undefined
    ) {
      throw apiError('VALIDATION', '바꿀 칸이 없어요');
    }
    // 목표만은 여기서 안 바꾼다(PUT …/target). 재는 법을 바꿀 때만 새 단위의 목표로 같이 온다
    if (dto.measure === undefined && (dto.target !== undefined || dto.minSessionMinutes !== undefined))
      throw apiError('VALIDATION', '목표는 기간 목표에서 바꿔요');
    const cur = await this.mine(this.db.manager, me.id, id);
    if (dto.categoryId !== undefined) await this.checkCategory(me.id, dto.categoryId);
    const measure = dto.measure !== undefined && dto.measure !== cur.measure ? dto.measure : null;
    if (dto.measure !== undefined && !measure && (dto.target !== undefined || dto.minSessionMinutes !== undefined))
      throw apiError('VALIDATION', '재는 법이 그대로예요 · 목표는 기간 목표에서 바꿔요');
    let minSession: number | null = null;
    if (measure) {
      if (cur.scope === 'group') throw apiError('VALIDATION', '그룹 챌린지는 재는 법을 못 바꿔요');
      if (dto.target === undefined) throw apiError('VALIDATION', '재는 법을 바꾸면 목표도 같이 정해 주세요');
      minSession = checkTarget(measure, cur.isHabit, dto.target, dto.minSessionMinutes);
    }
    if (dto.name !== undefined) cur.name = dto.name;
    if (dto.categoryId !== undefined) cur.categoryId = dto.categoryId;
    if (dto.whenHint !== undefined) cur.whenHint = dto.whenHint;
    if (dto.repeats !== undefined) cur.repeats = dto.repeats;
    await this.db.transaction(async (em) => {
      if (measure) {
        // 챌린지 행을 잠그고 본다 — 두 기기가 동시에 바꾸지 않게. (기록 올리기는 이 행을 잠그지 않아, 같은 순간 첫 기록과는
        // 엇갈릴 수 있다 — 혼자 챌린지라 같은 사람이 같은 순간 두 일을 해야 해서 받아들임)
        await em.getRepository(Challenge).findOne({ where: { id: cur.id }, lock: { mode: 'pessimistic_write' } });
        const started = await em.query(
          `SELECT 1 FROM challenge_members m
            WHERE m.challenge_id = $1
              AND (EXISTS (SELECT 1 FROM records r WHERE r.member_id = m.id AND r.deleted_at IS NULL)
                OR EXISTS (SELECT 1 FROM member_periods p WHERE p.member_id = m.id AND p.finalized_at IS NOT NULL))
            LIMIT 1`,
          [cur.id],
        );
        if ((started as unknown[]).length) throw apiError('CHALLENGE_STARTED');
        cur.measure = measure;
        await em.query(
          `UPDATE member_periods p SET target = $2, min_session_minutes = $3
             FROM challenge_members m
            WHERE p.member_id = m.id AND m.challenge_id = $1 AND p.finalized_at IS NULL`,
          [cur.id, dto.target, minSession],
        );
      }
      await em.getRepository(Challenge).save(cur);
    });
    const range = currentPeriod(cur.period, now);
    return toDto(cur, await this.myPeriod(this.db.manager, me.id, cur.id, range.start), me.id);
  }

  // 끝내기 — archived_at. 기록·지난 달성률은 남는다. 두 번 눌러도 204.
  async archive(me: Requester, id: string): Promise<void> {
    await this.db
      .getRepository(Challenge)
      .update({ id, ownerId: me.id, archivedAt: IsNull() }, { archivedAt: new Date() });
  }

  // 내 기간 목표 설정·수정(upsert). {start} 는 그 챌린지 기간의 시작일. 확정된 기간은 409.
  // 그룹 챌린지는 만든 사람이 아니어도 참여 중이면 자기 목표를 고친다(목표는 각자).
  async setTarget(
    me: Requester,
    id: string,
    rawStart: string,
    dto: SetTargetDto,
    now = new Date(),
  ): Promise<ChallengeResultDto> {
    const challenge = await this.joined(this.db.manager, me.id, id);
    const start = parsePeriodStart(challenge.period, rawStart, now);
    if (!start) {
      throw apiError(
        'VALIDATION',
        challenge.period === 'week'
          ? '주 목표는 이번 주·다음 주 월요일 날짜로 골라요'
          : '달 목표는 이번 달·다음 달 1일 날짜로 골라요',
      );
    }
    const minSession = checkTarget(challenge.measure, challenge.isHabit, dto.target, dto.minSessionMinutes);
    const range = periodOf(challenge.period, start);
    if (dto.monthlyGoalId) await this.checkGoal(me.id, dto.monthlyGoalId, challenge.period, start);
    const goal = dto.monthlyGoalId === undefined ? {} : { monthlyGoalId: dto.monthlyGoalId };
    const gap = await this.gapFor(me, challenge.period, range, now);
    const period = await this.db.transaction(async (em) => {
      const member = await em
        .getRepository(ChallengeMember)
        .findOneByOrFail({ challengeId: challenge.id, userId: me.id });
      const repo = em.getRepository(MemberPeriod);
      // 행을 잠가 확정 크론·두 기기와 엇갈리지 않게. 없으면 만든다(같은 기간 하나 — UNIQUE 가 받친다).
      const cur = await repo.findOne({
        where: { memberId: member.id, periodStart: start },
        lock: { mode: 'pessimistic_write' },
      });
      if (cur?.finalizedAt) throw apiError('PERIOD_FINALIZED');
      if (cur) {
        cur.target = dto.target;
        cur.minSessionMinutes = minSession;
        Object.assign(cur, goal);
        return repo.save(cur);
      }
      await repo
        .createQueryBuilder()
        .insert()
        .values({
          memberId: member.id,
          periodStart: start,
          periodEnd: range.end,
          target: dto.target,
          minSessionMinutes: minSession,
          ...goal,
        })
        .orIgnore()
        .execute();
      if (dto.monthlyGoalId === undefined) await inheritMonthlyGoal(em, member.id, challenge.period, start);
      const row = await repo.findOneByOrFail({ memberId: member.id, periodStart: start });
      if (row.target !== dto.target || row.minSessionMinutes !== minSession) {
        // 동시에 들어온 다른 요청이 먼저 만들었다 — 내 값으로 덮는다
        row.target = dto.target;
        row.minSessionMinutes = minSession;
        Object.assign(row, goal);
        return repo.save(row);
      }
      return row;
    });
    return result(challenge, period, gap, me.id);
  }

  // 그룹 챌린지 참여(#38) + 이번 기간 내 목표. 그 그룹의 지금 멤버만(나간 멤버·닫힌 그룹·남의 그룹은 404 — 없는 것과 같은 문구).
  // 멱등: 이미 참여 중이면 아무것도 바꾸지 않고 지금 상태를 돌려준다(joined=false). 목표를 바꾸려면 setTarget.
  // 나갔다가(#41 left_at) 다시 들어오면 같은 참여 행을 되살리고 보낸 목표를 이번 기간에 둔다 — 기록·지난 기간이 그 행에 매달려 있어서.
  async join(
    me: Requester,
    id: string,
    dto: JoinChallengeDto,
    now = new Date(),
  ): Promise<ChallengeResultDto & { joined: boolean }> {
    const plan = await this.planJoin(me, id, dto, now);
    return this.db.transaction((em) => this.applyJoin(em, plan));
  }

  // 참여 1단계 — 트랜잭션 밖에서 읽기만(챌린지·목표 검사·틈). 틈 계산은 다른 연결을 빌리므로 잠금을 쥔 트랜잭션 안에서 부르지 않는다
  // (풀 5개 — 초대 수락이 그룹 행을 잠근 채 연결을 하나 더 빌리면 동시 수락 몇 개로 풀이 바닥남, 리뷰 11-02).
  // groupId 를 주면(초대 수락) 그 그룹 챌린지여야 하고, 멤버 검사는 2단계에서 — 수락하는 사람은 아직 멤버가 아니라서.
  // 안 주면 멤버 검사를 먼저 해서, 그룹 밖 사람이 목표 검사 400 으로 남의 챌린지가 있는지·측정이 뭔지 알아내지 못하게.
  async planJoin(me: Requester, id: string, dto: JoinChallengeDto, now: Date, groupId?: string): Promise<JoinPlan> {
    const challenge = await this.db.getRepository(Challenge).findOneBy({ id, archivedAt: IsNull() });
    if (
      !challenge ||
      challenge.scope !== 'group' ||
      !challenge.groupId ||
      (groupId !== undefined && challenge.groupId !== groupId)
    ) {
      throw apiError('NOT_FOUND', JOIN_NOT_FOUND);
    }
    if (groupId === undefined) await this.checkGroupMember(this.db.manager, me.id, challenge.groupId, JOIN_NOT_FOUND);
    const minSession = checkTarget(challenge.measure, challenge.isHabit, dto.target, dto.minSessionMinutes);
    const range = currentPeriod(challenge.period, now);
    const gap = await this.gapFor(me, challenge.period, range, now);
    return { userId: me.id, challenge, target: dto.target, minSession, range, gap };
  }

  // 참여 2단계 — 부르는 쪽 트랜잭션(em) 안에서 쓰기만. 초대 수락은 그룹 참여와 같은 em 으로 불러 하나라도 실패하면 함께 되돌린다.
  async applyJoin(em: EntityManager, plan: JoinPlan): Promise<ChallengeResultDto & { joined: boolean }> {
    const { userId, challenge, range } = plan;
    await this.checkGroupMember(em, userId, challenge.groupId as string, JOIN_NOT_FOUND, true);
    const members = em.getRepository(ChallengeMember);
    // 같은 사람 두 요청이 겹쳐도 행 하나(UNIQUE challenge_id·user_id) — 진 쪽은 아래에서 이미 참여로 읽힌다
    const ins = await members
      .createQueryBuilder()
      .insert()
      .values({ challengeId: challenge.id, userId })
      .orIgnore()
      .returning('id')
      .execute();
    const member = await members.findOneOrFail({
      where: { challengeId: challenge.id, userId },
      lock: { mode: 'pessimistic_write' },
    });
    const fresh = (ins.raw as unknown[]).length > 0 || member.leftAt !== null;
    const periods = em.getRepository(MemberPeriod);
    if (fresh) {
      if (member.leftAt !== null) await members.update({ id: member.id }, { leftAt: null });
      await periods
        .createQueryBuilder()
        .insert()
        .values({
          memberId: member.id,
          periodStart: range.start,
          periodEnd: range.end,
          target: plan.target,
          minSessionMinutes: plan.minSession,
        })
        .orIgnore()
        .execute();
      // 같은 기간 안에 나갔다 다시 오면 그 기간 행이 이미 있다 — 확정 전이면 보낸 목표로(조용히 버리지 않게, 리뷰 11-02)
      await periods.update(
        { memberId: member.id, periodStart: range.start, finalizedAt: IsNull() },
        { target: plan.target, minSessionMinutes: plan.minSession },
      );
    }
    const period = await periods.findOneBy({ memberId: member.id, periodStart: range.start });
    if (!period)
      return { challenge: toDto(challenge, null, userId), warnings: [], gapMinutes: plan.gap, joined: fresh }; // 이미 참여 중인데 이번 기간 목표가 없음(이어하기 대기)
    return { ...result(challenge, period, plan.gap, userId), joined: fresh };
  }

  // 그룹 나가기·탈퇴(#41)의 챌린지 몫 — groups 트랜잭션(em) 안에서. 그 그룹 챌린지 참여를 끊고(기록·지난 기간은 남음),
  // 내가 만든 그룹 챌린지는 새 그룹 주인에게 넘긴다(아무도 이름·끝내기를 못 하는 챌린지가 남지 않게). 그룹이 닫히면 넘길 사람 없음(null).
  async leaveGroupChallenges(
    em: EntityManager,
    userId: string,
    groupId: string,
    newOwnerId: string | null,
  ): Promise<void> {
    await em.query(
      `UPDATE challenge_members cm SET left_at = now() FROM challenges c
        WHERE c.id = cm.challenge_id AND c.group_id = $2 AND cm.user_id = $1 AND cm.left_at IS NULL`,
      [userId, groupId],
    );
    if (newOwnerId)
      await em.query(`UPDATE challenges SET owner_id = $3 WHERE group_id = $2 AND owner_id = $1`, [
        userId,
        groupId,
        newOwnerId,
      ]);
  }

  // groups 모듈용 조회(groups → challenges 방향, 코드설계 2-1). 그 그룹들의 끝나지 않은 그룹 챌린지 + 내가 참여 중인지. 만든 순서.
  async groupChallenges(userId: string, groupIds: string[]): Promise<GroupChallenge[]> {
    if (groupIds.length === 0) return [];
    const rows = (await this.db.query(
      `SELECT c.id, c.group_id, c.name, c.measure, c.period, c.is_habit, c.repeats, (m.id IS NOT NULL) AS joined
         FROM challenges c
         LEFT JOIN challenge_members m ON m.challenge_id = c.id AND m.user_id = $1 AND m.left_at IS NULL
        WHERE c.group_id = ANY($2::uuid[]) AND c.archived_at IS NULL
        ORDER BY c.created_at`,
      [userId, groupIds],
    )) as {
      id: string;
      group_id: string;
      name: string;
      measure: Measure;
      period: Period;
      is_habit: boolean;
      repeats: boolean;
      joined: boolean;
    }[];
    return rows.map((r) => ({
      id: r.id,
      groupId: r.group_id,
      name: r.name,
      measure: r.measure,
      period: r.period,
      isHabit: r.is_habit,
      repeats: r.repeats,
      joined: r.joined,
    }));
  }

  // 초대 미리보기·수락용: 그 그룹의 끝나지 않은 챌린지면 이름, 아니면 null(남의 그룹 챌린지 id 로 이름을 캐내지 못하게).
  async groupChallengeName(groupId: string, id: string): Promise<string | null> {
    const row = await this.db.getRepository(Challenge).findOneBy({ id, groupId, archivedAt: IsNull() });
    return row?.name ?? null;
  }

  // 그 기간 틈과 비교해 OVER_GAP. 시간표가 없으면(주 행을 못 만듦) 틈 null·경고 없음 — 만들기를 막을 이유는 아니라서.
  private async gapFor(me: Requester, period: Period, range: PeriodRange, now: Date): Promise<number | null> {
    // 주 챌린지는 그 주의 틈. 달 챌린지는 이번 주 틈으로 어림(period.ts).
    const weekStart = period === 'week' ? range.start : periodOf('week', kstDate(now)).start;
    try {
      const week = await this.weeks.get(me.id, weekStart, me.mealsAsGap);
      return periodGap(period, week.gap.gapMinutes, range);
    } catch (e) {
      if (
        e instanceof Object &&
        'getResponse' in e &&
        (e as { getResponse(): { error?: { code?: string } } }).getResponse()?.error?.code === 'NO_TIMETABLE'
      )
        return null;
      throw e;
    }
  }

  private async mine(em: EntityManager, userId: string, id: string): Promise<Challenge> {
    const row = await em.getRepository(Challenge).findOneBy({ id, ownerId: userId, archivedAt: IsNull() });
    if (!row) throw apiError('NOT_FOUND');
    return row;
  }

  // 참여 중(나가지 않은)인 챌린지. 그룹 챌린지는 만든 사람이 아니어도 된다 — 기간 목표처럼 '내 것'만 바꾸는 곳에서 쓴다.
  // 이름·끝내기처럼 챌린지 자체를 바꾸는 곳은 mine()(만든 사람만).
  private async joined(em: EntityManager, userId: string, id: string): Promise<Challenge> {
    const row = await em
      .getRepository(Challenge)
      .createQueryBuilder('c')
      .innerJoin(ChallengeMember, 'm', 'm.challenge_id = c.id AND m.user_id = :userId AND m.left_at IS NULL', {
        userId,
      })
      .where('c.id = :id AND c.archived_at IS NULL', { id })
      .getOne();
    if (!row) throw apiError('NOT_FOUND');
    return row;
  }

  // 그 그룹의 지금 멤버인지(닫힌 그룹·나간 멤버는 아님). group_members 는 groups 모듈 소유지만 groups → challenges 방향이라
  // groups 서비스를 부를 수 없어 읽기 전용 SQL 한 줄로 본다 — 코드설계 2-1 예외 (5). 남의 그룹은 있는지도 알리지 않게 404.
  // lock = 트랜잭션 안에서 그룹 행을 FOR SHARE 로 잡고 본다 — 나가기·탈퇴(그룹 행 FOR UPDATE)와 차례를 세워, 나간 그룹에 참여 행이 남지 않게(#41 리뷰)
  private async checkGroupMember(
    em: EntityManager,
    userId: string,
    groupId: string,
    message = '그 그룹을 찾을 수 없어요',
    lock = false,
  ): Promise<void> {
    const rows = (await em.query(
      `SELECT 1 FROM group_members gm JOIN groups g ON g.id = gm.group_id
        WHERE gm.group_id = $1 AND gm.user_id = $2 AND gm.left_at IS NULL AND g.closed_at IS NULL${lock ? ' FOR SHARE OF g' : ''}`,
      [groupId, userId],
    )) as unknown[];
    if (rows.length === 0) throw apiError('NOT_FOUND', message);
  }

  private async checkCategory(userId: string, categoryId: string | null): Promise<void> {
    if (categoryId !== null && !(await this.categories.isMine(userId, categoryId)))
      throw apiError('NOT_FOUND', '그 카테고리를 찾을 수 없어요');
  }

  private async myPeriod(
    em: EntityManager,
    userId: string,
    challengeId: string,
    start: string,
  ): Promise<PeriodTargetDto | null> {
    const row = await em
      .getRepository(MemberPeriod)
      .createQueryBuilder('p')
      .innerJoin(ChallengeMember, 'm', 'm.id = p.member_id AND m.user_id = :userId AND m.challenge_id = :challengeId', {
        userId,
        challengeId,
      })
      .where('p.period_start = :start', { start })
      .getOne();
    return row ? toPeriodDto(row) : null;
  }
  // 월 목표 연결(#37): 내 목표이고, 그 기간이 속한 달(주 = 목요일이 든 달, 달 = 그 달)의 것이어야 한다.
  private async checkGoal(userId: string, goalId: string, period: Period, periodStart: string): Promise<void> {
    const month = await this.monthlyGoals.monthOfMine(userId, goalId);
    if (!month) throw apiError('NOT_FOUND');
    if (month !== periodMonth(period, periodStart))
      throw apiError('VALIDATION', '그 기간이 속한 달의 목표만 연결할 수 있어요');
  }

  // 목표 조정(#33). targets 가 null 이면 '그대로'. 그룹 챌린지도 내 기간 행만 바뀌고 아무에게도 안 알린다.
  // 같은 사람 동시 쓰기는 users 행 잠금(코드설계 2-1). 확정된 주는 409, 줄이기만(늘리면 400 — 목표를 올리는 건 정하기 화면에서).
  async adjustWeek(
    me: Requester,
    weekStart: string,
    targets: { challengeId: string; target: number }[] | null,
    now = new Date(),
  ): Promise<void> {
    const week = await this.weeks.get(me.id, weekStart, me.mealsAsGap);
    if (week.finalizedAt) throw apiError('PERIOD_FINALIZED');
    if (!targets) {
      await this.weeks.dismissAdjust(me.id, weekStart);
      return;
    }
    if (new Set(targets.map((t) => t.challengeId)).size !== targets.length)
      throw apiError('VALIDATION', '같은 챌린지가 두 번 있어요');
    await this.db.transaction(async (em) => {
      await em.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [me.id]);
      for (const t of targets) {
        const [p] = (await em.query(
          `SELECT p.id, p.target, p.finalized_at FROM member_periods p
             JOIN challenge_members m ON m.id = p.member_id AND m.user_id = $1 AND m.left_at IS NULL
             JOIN challenges c ON c.id = m.challenge_id AND c.archived_at IS NULL AND c.period = 'week'
            WHERE m.challenge_id = $2 AND p.period_start = $3`,
          [me.id, t.challengeId, weekStart],
        )) as { id: string; target: number; finalized_at: Date | null }[];
        if (!p) throw apiError('NOT_FOUND', '이번 주 목표가 없는 챌린지예요');
        if (p.finalized_at) throw apiError('PERIOD_FINALIZED');
        if (t.target > p.target) throw apiError('VALIDATION', '조정은 목표를 줄이기만 해요');
        await em.query(
          `UPDATE member_periods SET original_target = COALESCE(original_target, target), target = $2, adjusted_at = $3, gap_at_adjust = $4 WHERE id = $1 AND finalized_at IS NULL`,
          [p.id, t.target, now, week.gap.gapMinutes],
        );
      }
    });
  }

  // 탈퇴(#90 A안, 11-03) — admin AccountService 가 한 트랜잭션(em)에서 부른다. 정책: 확정 숫자(user_weeks·member_periods)만 남기고 개인 내용은 지운다.
  // 혼자 챌린지는 이름을 가리고 끝냄(지우면 member_periods 확정 달성률도 지워져서). 그룹 챌린지는 나가기에서 주인이 넘어갔고 이름은 그룹 것이라 그대로 —
  // 단 마지막 멤버로 나가 그룹이 닫혀 넘길 사람이 없었던 것은 여전히 내 것이라 같이 가림(#90 리뷰). leaveAllTx 뒤에 부른다.
  async anonymizeForWithdraw(em: EntityManager, userId: string): Promise<void> {
    await em.query('DELETE FROM suggestion_dismissals WHERE user_id = $1', [userId]); // '괜찮아요'(#35)
    await em.query(
      `UPDATE challenges SET name = '(탈퇴)', category_id = NULL, archived_at = COALESCE(archived_at, now())
        WHERE owner_id = $1 AND (scope = 'solo' OR group_id IN (SELECT id FROM groups WHERE closed_at IS NOT NULL))`,
      [userId],
    );
  }
}

// 넘어온 양: 바로 앞 기간(끝난 날 = 이번 기간 시작 전날)이 '다음 주로'였고 확정돼 못 채운 게 있을 때만.
function carriedOf(periodStart: string, r: Record<string, unknown>): number | null {
  if (r.last_outcome !== 'carry' || r.last_rate == null || r.last_end !== addDays(periodStart, -1)) return null;
  const target = r.last_target as number;
  const left = Math.round(target * (1 - Number(r.last_rate)));
  return left > 0 ? left : null;
}

// 그 기간 틈과 비교해 OVER_GAP. 틈이 null(시간표 없음)이면 경고 없음.
function result(challenge: Challenge, period: MemberPeriod, gap: number | null, userId: string): ChallengeResultDto {
  const warnings: WarningDto[] = [];
  if (gap !== null && gapUse(challenge.measure, challenge.isHabit, period.target, period.minSessionMinutes) > gap)
    warnings.push({ code: 'OVER_GAP' });
  return { challenge: toDto(challenge, toPeriodDto(period), userId), warnings, gapMinutes: gap };
}

// 기간이 속한 달 'YYYY-MM' — 주는 목요일 기준(monthAnchorOf 와 같음), 달은 그 달
export function periodMonth(period: Period, periodStart: string): string {
  return period === 'week' ? monthOfWeek(periodStart) : periodStart.slice(0, 7);
}

// 새 기간 행이 월 목표 연결을 이어받는다(#37): 바로 앞 기간이 같은 달 목표에 연결돼 있었으면 그대로 — 매주 다시 고르지 않게.
// 달이 바뀌면 안 이어받는다(목표는 달마다). 이미 연결이 있으면 그대로. 기간 행을 새로 까는 곳(이어하기·회고 carry·목표 정하기·기록)이 부른다.
export async function inheritMonthlyGoal(
  em: EntityManager,
  memberId: string,
  period: Period,
  periodStart: string,
): Promise<void> {
  await em.query(
    `UPDATE member_periods p SET monthly_goal_id = prev.goal FROM (
        SELECT lp.monthly_goal_id AS goal FROM member_periods lp JOIN monthly_goals g ON g.id = lp.monthly_goal_id
         WHERE lp.member_id = $1 AND lp.period_start < $2::date AND g.month = $3::date
         ORDER BY lp.period_start DESC LIMIT 1) prev
      WHERE p.member_id = $1 AND p.period_start = $2::date AND p.monthly_goal_id IS NULL`,
    [memberId, periodStart, `${periodMonth(period, periodStart)}-01`],
  );
}

function toPeriodDto(p: MemberPeriod): PeriodTargetDto {
  return {
    periodStart: p.periodStart,
    periodEnd: p.periodEnd,
    target: p.target,
    minSessionMinutes: p.minSessionMinutes,
    finalizedAt: p.finalizedAt,
    originalTarget: p.originalTarget,
    gapAtAdjust: p.gapAtAdjust,
    monthlyGoalId: p.monthlyGoalId,
  };
}

// userId = 요청한 사람 — 그룹 챌린지는 만든 사람만 이름·끝내기를 하니 화면이 칸을 잠그려고 isOwner 를 같이 준다(#38)
export function toDto(c: Challenge, myPeriod: PeriodTargetDto | null, userId: string): ChallengeDto {
  return {
    id: c.id,
    name: c.name,
    categoryId: c.categoryId,
    measure: c.measure,
    period: c.period,
    repeats: c.repeats,
    isHabit: c.isHabit,
    whenHint: c.whenHint,
    scope: c.scope,
    groupId: c.groupId,
    isOwner: c.ownerId === userId,
    createdAt: c.createdAt,
    archivedAt: c.archivedAt,
    myPeriod,
  };
}
