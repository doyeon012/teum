import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, IsNull } from 'typeorm';
import { CategoriesService } from '../categories/categories.service.js';
import { apiError } from '../common/errors.js';
import { addDays, kstDate } from '../common/kst.js';
import { WeeksService } from '../weeks/weeks.service.js';
import { ChallengeMember } from './challenge-member.entity.js';
import { Challenge, type Measure, type Period } from './challenge.entity.js';
import {
  type ChallengeCardDto,
  type ChallengeDto,
  type ChallengeResultDto,
  type ChallengesWeekDto,
  type PendingChallengeDto,
  type CreateChallengeDto,
  type PeriodTargetDto,
  type SetTargetDto,
  TARGET_MAX,
  type UpdateChallengeDto,
  type WarningDto,
} from './challenges.dto.js';
import { MemberPeriod } from './member-period.entity.js';
import { Category } from '../categories/category.entity.js';
import { currentPeriod, daysIn, gapUse, isCurrentOrNextWeek, parsePeriodStart, periodForWeek, periodGap, periodOf, type PeriodRange } from './period.js';

// 요청한 사람의 설정 중 틈 계산에 필요한 것(AuthGuard 가 users 행을 이미 읽어 둠).
export type Requester = { id: string; mealsAsGap: boolean };

// 측정 방식에 맞는 목표인지. 횟수+최소만 1회 최소를 받고, 나머지는 받지 않는다(조용히 버리지 않고 400 — 폰 버그를 바로 드러내게).
function checkTarget(measure: Measure, isHabit: boolean, target: number, minSessionMinutes: number | null | undefined): number | null {
  if (target < 1 && !isHabit) throw apiError('VALIDATION', '목표는 1 이상이어야 해요'); // 0 은 습관만(틈 0분)
  if (measure === 'count_min') {
    if (minSessionMinutes == null) throw apiError('VALIDATION', '횟수+최소는 1회 최소 시간이 필요해요');
  } else if (minSessionMinutes != null) {
    throw apiError('VALIDATION', '1회 최소 시간은 횟수+최소에서만 써요');
  }
  if (measure !== 'time' && target > TARGET_MAX.count) throw apiError('VALIDATION', `횟수는 ${TARGET_MAX.count}회까지예요`);
  return measure === 'count_min' ? (minSessionMinutes as number) : null;
}

@Injectable()
export class ChallengesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly weeks: WeeksService,
    private readonly categories: CategoriesService,
  ) {}

  // 만들기 + 내 참여 + 이번 기간 목표. 한 트랜잭션. 틈보다 큰 목표는 막지 않고 OVER_GAP 으로 알려만 준다(이슈 '지킬 것').
  async create(me: Requester, dto: CreateChallengeDto, now = new Date()): Promise<ChallengeResultDto> {
    const minSession = checkTarget(dto.measure, dto.isHabit ?? false, dto.target, dto.minSessionMinutes);
    await this.checkCategory(me.id, dto.categoryId ?? null);
    const range = currentPeriod(dto.period, now);
    const gap = await this.gapFor(me, dto.period, range, now); // 새 행과 무관하니 트랜잭션 앞에서 — 여기서 실패해도 챌린지가 반만 생기지 않게(리뷰 10-25)
    const { challenge, period } = await this.db.transaction(async (em) => {
      const challenge = await em.getRepository(Challenge).save(
        em.getRepository(Challenge).create({
          ownerId: me.id,
          name: dto.name,
          categoryId: dto.categoryId ?? null,
          measure: dto.measure,
          period: dto.period,
          repeats: dto.repeats,
          scope: 'solo',
          groupId: null,
          isHabit: dto.isHabit ?? false,
          whenHint: dto.whenHint ?? null,
        }),
      );
      const member = await em.getRepository(ChallengeMember).save(em.getRepository(ChallengeMember).create({ challengeId: challenge.id, userId: me.id }));
      const period = await em.getRepository(MemberPeriod).save(
        em.getRepository(MemberPeriod).create({
          memberId: member.id,
          periodStart: range.start,
          periodEnd: range.end,
          target: dto.target,
          minSessionMinutes: minSession,
        }),
      );
      return { challenge, period };
    });
    return result(challenge, period, gap);
  }

  // 8번 정하기 화면 한 장. 그 주 내 챌린지 카드 + 쓰기로 한 틈 + 이어하기 대기 + 첫 주 여부.
  // 틈은 weeks 가 그 주 행을 만들며 계산(6번과 같은 숫자). 달 챌린지는 그 주가 속한 달(목요일 기준, period.ts)의 목표를 보여 준다.
  async week(me: Requester, weekStart: string, now = new Date()): Promise<ChallengesWeekDto> {
    const weekRange = periodOf('week', weekStart);
    const monthRange = periodForWeek('month', weekStart);
    const rows = await this.db
      .getRepository(Challenge)
      .createQueryBuilder('c')
      .innerJoin(ChallengeMember, 'm', 'm.challenge_id = c.id AND m.user_id = :userId AND m.left_at IS NULL', { userId: me.id })
      .leftJoin(Category, 'cat', 'cat.id = c.category_id')
      .leftJoin(MemberPeriod, 'p', 'p.member_id = m.id AND p.period_start = CASE WHEN c.period = :week THEN :weekStart::date ELSE :monthStart::date END', {
        week: 'week',
        weekStart,
        monthStart: monthRange.start,
      })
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
      .where('c.owner_id = :userId AND c.archived_at IS NULL', { userId: me.id })
      .orderBy('c.created_at', 'ASC')
      .select('c')
      .addSelect('cat.name', 'category_name')
      .addSelect('p.period_start::text', 'p_start') // date 는 raw 로 읽으면 Date 가 되어 문자열로
      .addSelect('p.period_end::text', 'p_end')
      .addSelect('p.target', 'p_target')
      .addSelect('p.min_session_minutes', 'p_min')
      .addSelect('p.finalized_at', 'p_finalized')
      .addSelect('last.target', 'last_target')
      .addSelect('last.min_session_minutes', 'last_min')
      .addSelect('last.outcome', 'last_outcome')
      .addSelect('last.period_end', 'last_end')
      .addSelect('last.achieved_rate', 'last_rate')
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
            }
          : null;
      const use = myPeriod ? gapUse(c.measure, c.isHabit, myPeriod.target, myPeriod.minSessionMinutes) : 0;
      cards.push({
        ...toDto(c, myPeriod),
        categoryName: (r.category_name as string | null) ?? null,
        weekUseMinutes: c.period === 'week' ? use : Math.round((use * 7) / monthDays),
        progress: null,
        carried: carriedOf(c.period === 'week' ? weekStart : monthRange.start, r),
      });
      // 이어하기 대기: 반복이고, 이번 기간 목표가 없고, 지난 기간 목표가 있을 때. 회고 '여기까지'는 못 채운 양만 안 넘긴다(챌린지 끝 아님, 리뷰 10-26)
      if (!myPeriod && c.repeats && r.last_target != null && (r.last_target as number) > 0) {
        pending.push({ id: c.id, name: c.name, period: c.period, lastTarget: r.last_target as number, lastMinSessionMinutes: (r.last_min as number | null) ?? null });
      }
    });
    const [{ n }] = (await this.db.query(
      'SELECT count(*)::int AS n FROM member_periods p JOIN challenge_members m ON m.id = p.member_id WHERE m.user_id = $1 AND p.period_end < $2',
      [me.id, weekStart],
    )) as [{ n: number }];
    const gap = await this.gapFor(me, 'week', weekRange, now);
    return {
      weekStart,
      gapMinutes: gap,
      usedMinutes: cards.reduce((a, c) => a + c.weekUseMinutes, 0),
      challenges: cards,
      pending,
      firstWeek: n === 0,
    };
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
            .values({ memberId: member.id, periodStart: range.start, periodEnd: range.end, target: p.lastTarget, minSessionMinutes: p.lastMinSessionMinutes })
            .orIgnore()
            .execute();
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
  async decideOutcomes(me: Requester, weekStart: string, choices: { challengeId: string; outcome: 'carry' | 'stop' }[]): Promise<void> {
    const next = addDays(weekStart, 7);
    await this.db.transaction(async (em) => {
      const rows = (await em.query(
        `SELECT p.id, p.target, p.min_session_minutes, p.member_id, c.id AS challenge_id
           FROM member_periods p JOIN challenge_members m ON m.id = p.member_id AND m.user_id = $1
           JOIN challenges c ON c.id = m.challenge_id
          WHERE c.period = 'week' AND c.archived_at IS NULL AND p.period_start = $2
          FOR UPDATE OF p`,
        [me.id, weekStart],
      )) as { id: string; target: number; min_session_minutes: number | null; member_id: string; challenge_id: string }[];
      const picked = new Map(choices.map((x) => [x.challengeId, x.outcome]));
      const known = new Set(rows.map((r) => r.challenge_id));
      if ([...picked.keys()].some((id) => !known.has(id))) throw apiError('VALIDATION', '그 주에 고를 수 없는 챌린지가 있어요'); // 조용히 버리지 않고 400
      const repo = em.getRepository(MemberPeriod);
      for (const r of rows) {
        const outcome = picked.get(r.challenge_id) ?? 'stop';
        await repo.update({ id: r.id }, { outcome });
        if (outcome !== 'carry') continue;
        await repo
          .createQueryBuilder()
          .insert()
          .values({ memberId: r.member_id, periodStart: next, periodEnd: addDays(next, 6), target: r.target, minSessionMinutes: r.min_session_minutes })
          .orIgnore()
          .execute();
        await repo.update({ memberId: r.member_id, periodStart: next, target: 0, finalizedAt: IsNull() }, { target: r.target, minSessionMinutes: r.min_session_minutes });
      }
    });
  }

  // 이름·카테고리·언제·반복만. 끝낸 챌린지는 404(없는 것과 같이).
  async update(me: Requester, id: string, dto: UpdateChallengeDto, now = new Date()): Promise<ChallengeDto> {
    if (dto.name === undefined && dto.categoryId === undefined && dto.whenHint === undefined && dto.repeats === undefined) {
      throw apiError('VALIDATION', '바꿀 칸이 없어요');
    }
    const repo = this.db.getRepository(Challenge);
    const cur = await this.mine(this.db.manager, me.id, id);
    if (dto.categoryId !== undefined) await this.checkCategory(me.id, dto.categoryId);
    if (dto.name !== undefined) cur.name = dto.name;
    if (dto.categoryId !== undefined) cur.categoryId = dto.categoryId;
    if (dto.whenHint !== undefined) cur.whenHint = dto.whenHint;
    if (dto.repeats !== undefined) cur.repeats = dto.repeats;
    await repo.save(cur);
    const range = currentPeriod(cur.period, now);
    return toDto(cur, await this.myPeriod(this.db.manager, me.id, cur.id, range.start));
  }

  // 끝내기 — archived_at. 기록·지난 달성률은 남는다. 두 번 눌러도 204.
  async archive(me: Requester, id: string): Promise<void> {
    await this.db.getRepository(Challenge).update({ id, ownerId: me.id, archivedAt: IsNull() }, { archivedAt: new Date() });
  }

  // 내 기간 목표 설정·수정(upsert). {start} 는 그 챌린지 기간의 시작일. 확정된 기간은 409.
  async setTarget(me: Requester, id: string, rawStart: string, dto: SetTargetDto, now = new Date()): Promise<ChallengeResultDto> {
    const challenge = await this.mine(this.db.manager, me.id, id);
    const start = parsePeriodStart(challenge.period, rawStart, now);
    if (!start) {
      throw apiError('VALIDATION', challenge.period === 'week' ? '주 목표는 이번 주·다음 주 월요일 날짜로 골라요' : '달 목표는 이번 달·다음 달 1일 날짜로 골라요');
    }
    const minSession = checkTarget(challenge.measure, challenge.isHabit, dto.target, dto.minSessionMinutes);
    const range = periodOf(challenge.period, start);
    const gap = await this.gapFor(me, challenge.period, range, now);
    const period = await this.db.transaction(async (em) => {
      const member = await em.getRepository(ChallengeMember).findOneByOrFail({ challengeId: challenge.id, userId: me.id });
      const repo = em.getRepository(MemberPeriod);
      // 행을 잠가 확정 크론·두 기기와 엇갈리지 않게. 없으면 만든다(같은 기간 하나 — UNIQUE 가 받친다).
      const cur = await repo.findOne({ where: { memberId: member.id, periodStart: start }, lock: { mode: 'pessimistic_write' } });
      if (cur?.finalizedAt) throw apiError('PERIOD_FINALIZED');
      if (cur) {
        cur.target = dto.target;
        cur.minSessionMinutes = minSession;
        return repo.save(cur);
      }
      await repo
        .createQueryBuilder()
        .insert()
        .values({ memberId: member.id, periodStart: start, periodEnd: range.end, target: dto.target, minSessionMinutes: minSession })
        .orIgnore()
        .execute();
      const row = await repo.findOneByOrFail({ memberId: member.id, periodStart: start });
      if (row.target !== dto.target || row.minSessionMinutes !== minSession) {
        // 동시에 들어온 다른 요청이 먼저 만들었다 — 내 값으로 덮는다
        row.target = dto.target;
        row.minSessionMinutes = minSession;
        return repo.save(row);
      }
      return row;
    });
    return result(challenge, period, gap);
  }

  // 그 기간 틈과 비교해 OVER_GAP. 시간표가 없으면(주 행을 못 만듦) 틈 null·경고 없음 — 만들기를 막을 이유는 아니라서.
  private async gapFor(me: Requester, period: Period, range: PeriodRange, now: Date): Promise<number | null> {
    // 주 챌린지는 그 주의 틈. 달 챌린지는 이번 주 틈으로 어림(period.ts).
    const weekStart = period === 'week' ? range.start : periodOf('week', kstDate(now)).start;
    try {
      const week = await this.weeks.get(me.id, weekStart, me.mealsAsGap);
      return periodGap(period, week.gap.gapMinutes, range);
    } catch (e) {
      if (e instanceof Object && 'getResponse' in e && (e as { getResponse(): { error?: { code?: string } } }).getResponse()?.error?.code === 'NO_TIMETABLE') return null;
      throw e;
    }
  }

  private async mine(em: EntityManager, userId: string, id: string): Promise<Challenge> {
    const row = await em.getRepository(Challenge).findOneBy({ id, ownerId: userId, archivedAt: IsNull() });
    if (!row) throw apiError('NOT_FOUND');
    return row;
  }

  private async checkCategory(userId: string, categoryId: string | null): Promise<void> {
    if (categoryId !== null && !(await this.categories.isMine(userId, categoryId))) throw apiError('NOT_FOUND', '그 카테고리를 찾을 수 없어요');
  }

  private async myPeriod(em: EntityManager, userId: string, challengeId: string, start: string): Promise<PeriodTargetDto | null> {
    const row = await em
      .getRepository(MemberPeriod)
      .createQueryBuilder('p')
      .innerJoin(ChallengeMember, 'm', 'm.id = p.member_id AND m.user_id = :userId AND m.challenge_id = :challengeId', { userId, challengeId })
      .where('p.period_start = :start', { start })
      .getOne();
    return row ? toPeriodDto(row) : null;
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
function result(challenge: Challenge, period: MemberPeriod, gap: number | null): ChallengeResultDto {
  const warnings: WarningDto[] = [];
  if (gap !== null && gapUse(challenge.measure, challenge.isHabit, period.target, period.minSessionMinutes) > gap) warnings.push({ code: 'OVER_GAP' });
  return { challenge: toDto(challenge, toPeriodDto(period)), warnings, gapMinutes: gap };
}

function toPeriodDto(p: MemberPeriod): PeriodTargetDto {
  return { periodStart: p.periodStart, periodEnd: p.periodEnd, target: p.target, minSessionMinutes: p.minSessionMinutes, finalizedAt: p.finalizedAt };
}

export function toDto(c: Challenge, myPeriod: PeriodTargetDto | null): ChallengeDto {
  return {
    id: c.id,
    name: c.name,
    categoryId: c.categoryId,
    measure: c.measure,
    period: c.period,
    repeats: c.repeats,
    isHabit: c.isHabit,
    whenHint: c.whenHint,
    createdAt: c.createdAt,
    archivedAt: c.archivedAt,
    myPeriod,
  };
}
