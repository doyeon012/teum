import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Requester } from '../challenges/challenges.service.js';
import { ChallengesService } from '../challenges/challenges.service.js';
import type { Measure, Period } from '../challenges/challenge.entity.js';
import { countRange, periodForWeek } from '../challenges/period.js';
import { apiError } from '../common/errors.js';
import { addDays, kstDate, kstWeekStart } from '../common/kst.js';
import { WeeksService } from '../weeks/weeks.service.js';
import { BattlesService } from '../battles/battles.service.js';
import {
  achievedRate,
  clippedMinutes,
  deadlineOf,
  finalStreak,
  mergedMinutes,
  msRange,
  progressOf,
  restAdjustedTarget,
  type Rec,
} from './aggregate.js';
import { weekFacts } from './facts.js';
import type { Outcome, ReviewCategoryDto, ReviewChallengeDto, ReviewDto } from './review.dto.js';

type RecRow = Rec & { memberId: string; categoryId: string | null; categoryName: string | null };
const NO_CATEGORY = '분류 없음';

// 15·20번 회고 한 장. 집계 모듈이라 여러 테이블을 읽기 전용 SQL 로 읽는다(코드설계 2장). 쓰기는 소유 모듈 서비스로.
// 숫자 규칙: 마감(월 12:00) 뒤에 올라온 기록은 안 센다 — 확정 전 계산값과 확정 크론이 같은 답을 내게. 확정 뒤엔 저장값(쓴 시간·달성률·연속).
@Injectable()
export class ReviewService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly weeks: WeeksService,
    private readonly challenges: ChallengesService,
    private readonly battles: BattlesService,
  ) {}

  async get(me: Requester, weekStart: string, now = new Date()): Promise<ReviewDto> {
    if (weekStart > kstWeekStart(now)) throw apiError('VALIDATION', '아직 오지 않은 주예요');
    const weekEnd = addDays(weekStart, 6);
    const deadline = deadlineOf(weekEnd);
    const month = periodForWeek('month', weekStart);
    const wk = msRange(weekStart, weekEnd);
    const monthCount = countRange('month', month); // 세는 범위 = 목요일 규칙 주(#124)
    const mo = msRange(monthCount.start, monthCount.end);

    // 그 주 행. 이번 주인데 아직 없으면 만든다(오늘 화면과 같이). 지난 주에 없으면 만들지 않는다 — 안 쓴 주가 회고를 열었다고 생기지 않게.
    let week = await this.weekRow(me.id, weekStart);
    if (!week && weekStart === kstWeekStart(now)) {
      try {
        await this.weeks.get(me.id, weekStart, me.mealsAsGap);
        week = await this.weekRow(me.id, weekStart);
      } catch (e) {
        if (!(
          e instanceof Object &&
          'getResponse' in e &&
          (e as { getResponse(): { error?: { code?: string } } }).getResponse()?.error?.code === 'NO_TIMETABLE'
        ))
          throw e;
      }
    }

    const from = [weekStart, month.start].sort()[0];
    const to = [weekEnd, month.end].sort().at(-1) as string;
    const recs = (await this.db.query(
      `SELECT r.member_id, r.started_at, r.ended_at, r.qty, COALESCE(r.changed_at, r.created_at) AS created_at, -- 마감 판단 시각(#124)
              COALESCE(par.id, cat.id) AS category_id, COALESCE(par.name, cat.name) AS category_name
         FROM records r JOIN challenge_members m ON m.id = r.member_id JOIN challenges c ON c.id = m.challenge_id
         LEFT JOIN categories cat ON cat.id = c.category_id LEFT JOIN categories par ON par.id = cat.parent_id
        WHERE r.user_id = $1 AND r.deleted_at IS NULL AND r.ended_at IS NOT NULL
          AND r.ended_at >= $2::timestamptz AND r.started_at < $3::timestamptz`,
      [me.id, new Date(msRange(addDays(from, -1), to).startMs), new Date(msRange(from, addDays(to, 1)).endMs)],
    )) as {
      member_id: string;
      started_at: Date;
      ended_at: Date;
      qty: number;
      created_at: Date;
      category_id: string | null;
      category_name: string | null;
    }[];
    const all: (RecRow & { createdAt: Date })[] = recs.map((r) => ({
      memberId: r.member_id,
      startedAt: r.started_at,
      endedAt: r.ended_at,
      qty: r.qty,
      createdAt: r.created_at,
      categoryId: r.category_id,
      categoryName: r.category_name,
    }));
    const counted = all.filter((r) => r.createdAt.getTime() <= deadline.getTime()); // 그 주 숫자는 마감까지 올라온 것만
    const monthDeadline = deadlineOf(monthCount.end);
    const countedMonth = all.filter((r) => r.createdAt.getTime() <= monthDeadline.getTime());

    const periods = (await this.db.query(
      `SELECT c.id, c.name, c.measure, c.period, c.is_habit, c.archived_at, p.member_id, p.target, p.original_target, p.min_session_minutes, p.outcome, p.achieved_rate, p.finalized_at
         FROM member_periods p JOIN challenge_members m ON m.id = p.member_id AND m.user_id = $1
         JOIN challenges c ON c.id = m.challenge_id
        WHERE (c.period = 'week' AND p.period_start = $2) OR (c.period = 'month' AND p.period_start = $3)
        ORDER BY c.period DESC, c.created_at`,
      [me.id, weekStart, month.start],
    )) as {
      id: string;
      name: string;
      measure: Measure;
      period: Period;
      is_habit: boolean;
      archived_at: Date | null;
      member_id: string;
      target: number;
      original_target: number | null;
      min_session_minutes: number | null;
      outcome: Outcome | null;
      achieved_rate: string | null;
      finalized_at: Date | null;
    }[];
    const cur = kstWeekStart(now);
    const canSubmit = canSubmitWeek(weekStart, now);
    // 쉬어가기(#34): 이 주를 쉬었으면 주 챌린지는 보류(달성률 없음·못 채운 양 0), 달 챌린지는 그 달 쉰 주만큼 줄인 목표 — 확정 크론과 같은 규칙
    const resting = week?.is_rest ?? false;
    const monthRest = new Set(
      (
        (await this.db.query(
          `SELECT week_start::text AS w FROM user_weeks WHERE user_id = $1 AND is_rest AND week_start BETWEEN $2::date - 6 AND $3::date`,
          [me.id, month.start, month.end],
        )) as { w: string }[]
      ).map((r) => r.w),
    );
    const challenges: ReviewChallengeDto[] = periods.map((p) => {
      const isWeek = p.period === 'week';
      const held = isWeek && resting;
      const target = isWeek ? p.target : restAdjustedTarget(p.target, month.start, month.end, monthRest);
      const mine = (isWeek ? counted : countedMonth).filter((r) => r.memberId === p.member_id);
      const live = progressOf(p.measure, p.is_habit, p.min_session_minutes, mine, isWeek ? wk : mo);
      const rate = p.finalized_at
        ? p.achieved_rate === null
          ? null
          : Number(p.achieved_rate)
        : held
          ? null
          : achievedRate(live, target);
      // 확정 뒤엔 진행도 저장 달성률에서 — 확정 뒤 지운 기록에 진행만 흔들려 막대·숫자·넘어온 양이 어긋나지 않게(리뷰 10-26). 100% 넘게 한 건 라이브 값이 더 크다
      const progress =
        p.finalized_at && rate !== null ? (rate >= 1 ? Math.max(live, target) : Math.round(rate * target)) : live;
      return {
        id: p.id,
        name: p.name,
        measure: p.measure,
        period: p.period,
        isHabit: p.is_habit,
        target,
        originalTarget: p.original_target, // 목표 조정(#33) 전 — 조정 안 했으면 null
        minSessionMinutes: p.min_session_minutes,
        progress,
        achievedRate: rate,
        shortfall: !held && target > 0 ? Math.max(0, target - progress) : 0,
        outcome: p.outcome,
        archived: p.archived_at !== null,
        archivedOn: p.archived_at ? kstDate(new Date(p.archived_at)) : null,
        choosable: isWeek && p.archived_at === null && canSubmit,
      };
    });

    const gap = week?.gap_minutes ?? null;
    const merged = mergedMinutes(counted, wk);
    const used = week?.finalized_at ? (week.filled_minutes ?? 0) : gap !== null ? Math.min(merged, gap) : merged;
    const facts = await weekFacts(this.db, me.id, weekStart, deadline);
    const streak = week?.finalized_at
      ? (week.streak ?? 0)
      : finalStreak(weekStart, facts.weeksWithRecords, facts.restWeeks, facts.stored);
    const hadRecords = facts.weeksWithRecords.has(weekStart);
    const [{ best }] = (await this.db.query('SELECT best_streak AS best FROM users WHERE id = $1', [me.id])) as [
      { best: number },
    ];
    const [{ n: earlier }] = (await this.db.query(
      'SELECT count(*)::int AS n FROM member_periods p JOIN challenge_members m ON m.id = p.member_id WHERE m.user_id = $1 AND p.period_end < $2',
      [me.id, weekStart],
    )) as [{ n: number }];
    const yearOf = addDays(weekStart, 3).slice(0, 4); // 그 주 목요일의 해(주가 해를 걸칠 때)
    const [{ n: yearChallenges }] = (await this.db.query(
      `SELECT count(DISTINCT m.challenge_id)::int AS n FROM member_periods p JOIN challenge_members m ON m.id = p.member_id
        WHERE m.user_id = $1 AND p.period_start >= $2::date AND p.period_start <= $3::date`,
      [me.id, `${yearOf}-01-01`, `${yearOf}-12-31`],
    )) as [{ n: number }];
    const firstWeek = earlier === 0;

    return {
      weekStart,
      weekEnd,
      finalized: week?.finalized_at != null,
      firstWeek,
      isRest: week?.is_rest ?? false,
      gapMinutes: gap,
      usedMinutes: used,
      unrecordedMinutes: gap !== null ? Math.max(0, gap - used) : null,
      categories: byCategory(counted, wk),
      challenges,
      monthCategories: byCategory(all, mo).slice(0, 2),
      yearChallenges,
      streak,
      bestStreak: Math.max(best, streak),
      // 이번 주는 일요일(회고 열리는 날)부터만 — 주중에 주소로 열면 "목표가 컸나요?"가 이르다 (11-07 #88)
      advice: week?.is_rest || (weekStart === cur && !canSubmit) ? null : adviceOf(hadRecords, firstWeek, challenges, weekStart === cur),
      reviewedAt: week?.reviewed_at ?? null,
      battle: firstWeek ? null : await this.battles.resultFor(me.id, weekStart), // 팀 결과(#43) — 이겼든 졌든 '같이 ○% 채웠어요'
    };
  }

  // 회고 끝내기: 챌린지마다 carry/stop(challenges 소유) → reviewed_at(weeks 소유). 둘 다 멱등이라 중간에 끊겨도 다시 보내면 된다.
  // 이번 주는 일요일(KST)부터, 지난 주는 언제든 — 더 옛날 주에 다음 주 행을 몰래 깔지 못하게, 주 중간에 이번 주를 닫아 버리지 못하게(리뷰 10-26).
  async submit(
    me: Requester,
    weekStart: string,
    choices: { challengeId: string; outcome: Outcome }[],
    now = new Date(),
  ): Promise<ReviewDto> {
    if (!canSubmitWeek(weekStart, now))
      throw apiError('VALIDATION', '회고는 일요일부터 이번 주, 그 뒤엔 지난주만 끝낼 수 있어요');
    await this.challenges.decideOutcomes(me, weekStart, choices);
    await this.weeks.markReviewed(me.id, weekStart, now);
    return this.get(me, weekStart, now);
  }

  private async weekRow(userId: string, weekStart: string) {
    const rows = (await this.db.query(
      'SELECT gap_minutes, filled_minutes, streak, is_rest, reviewed_at, finalized_at FROM user_weeks WHERE user_id = $1 AND week_start = $2',
      [userId, weekStart],
    )) as {
      gap_minutes: number;
      filled_minutes: number | null;
      streak: number | null;
      is_rest: boolean;
      reviewed_at: Date | null;
      finalized_at: Date | null;
    }[];
    return rows[0] ?? null;
  }
}

// 카테고리별 분(대분류). 같은 시간에 두 챌린지를 기록했으면 각자 센다 — 카테고리 막대는 '어디에 썼나'라서.
function byCategory(recs: RecRow[], range: ReturnType<typeof msRange>): ReviewCategoryDto[] {
  const sum = new Map<string, ReviewCategoryDto>();
  for (const r of recs) {
    const m = clippedMinutes(r, range);
    if (m === 0) continue;
    const key = r.categoryId ?? '';
    const cur = sum.get(key) ?? { id: r.categoryId, name: r.categoryName ?? NO_CATEGORY, minutes: 0 };
    cur.minutes += m;
    sum.set(key, cur);
  }
  return [...sum.values()].sort((a, b) => b.minutes - a.minutes);
}

// 회고를 끝낼 수 있는 주: 일요일(KST)이면 이번 주, 언제든 지난 주.
function canSubmitWeek(weekStart: string, now: Date): boolean {
  const cur = kstWeekStart(now);
  const sunday = new Date(now.getTime() + 9 * 3_600_000).getUTCDay() === 0;
  return weekStart === addDays(cur, -7) || (weekStart === cur && sunday);
}

// 한 줄 조언(20번). 기록 없던 주는 누구에게나(쉬어간 주 빼고), 목표 크기 조언은 첫 주만. "실패"·"흘려보낸" 같은 말은 쓰지 않는다(이슈 '지킬 것').
function adviceOf(
  hadRecords: boolean,
  firstWeek: boolean,
  challenges: ReviewChallengeDto[],
  thisWeek: boolean,
): string | null {
  if (!hadRecords) return `${thisWeek ? '이번 주는' : '그 주엔'} 기록이 없었어요. 괜찮아요, 다음 주부터`;
  if (!firstWeek) return null;
  const rates = challenges
    .filter((c) => c.period === 'week' && c.achievedRate !== null)
    .map((c) => c.achievedRate as number);
  if (rates.length === 0) return null;
  if (rates.every((r) => r >= 1)) return '다 채웠어요. 다음 주엔 조금 올려볼까요?';
  if (rates.reduce((a, b) => a + b, 0) / rates.length < 0.5) return '목표가 컸나요? 다음 주엔 조금 줄여 봐요';
  return null;
}
