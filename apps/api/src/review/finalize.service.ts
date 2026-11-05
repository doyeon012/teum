import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Measure, Period } from '../challenges/challenge.entity.js';
import { countRange } from '../challenges/period.js';
import { addDays, kstDate, weekStartOf } from '../common/kst.js';
import { WeeksService } from '../weeks/weeks.service.js';
import { BattlesService } from '../battles/battles.service.js';
import {
  achievedRate,
  deadlineOf,
  finalStreak,
  mergedMinutes,
  msRange,
  progressOf,
  restAdjustedTarget,
} from './aggregate.js';
import { weekFacts } from './facts.js';

export type FinalizeResult = { createdWeeks: number; weeks: number; periods: number; battles: number; failed: number };

const MAX_ROWS = 2000; // 한 번에 이만큼. 남으면 다음 실행(14:00 예비)이 마저 — 서버 1대 · 30명이면 닿을 일 없음

// 기간 확정 크론(API 3-3). 마감(끝난 다음 날 12:00 KST)이 지난 것 중 아직 안 된 것을 전부 — 이미 있는 행은 놓친 주도 다음 실행이 따라잡는다.
// 앱을 안 연 사람의 빈 주 행은 가장 최근 주만 만든다(여러 주 놓쳐도 연속은 기록으로 끊겨 숫자는 같다 — 순위 분모만 빔, 리뷰 10-26).
// 확정 칸(user_weeks.filled_minutes·streak·finalized_at, member_periods.achieved_rate·finalized_at, users.best_streak)은
// 여기서 직접 UPDATE 한다 — 사람 한 명의 주 확정이 한 트랜잭션이어야 해서(코드설계 2장 모듈 규칙의 예외, 10-26).
// 모든 행은 `finalized_at IS NULL` 조건으로 한 번만 — 두 번 불려도(12:00·14:00) 결과가 같다.
@Injectable()
export class FinalizeService {
  private readonly log = new Logger(FinalizeService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly weeks: WeeksService,
    private readonly battles: BattlesService,
  ) {}

  async run(now = new Date()): Promise<FinalizeResult> {
    const lastEnd = lastClosedDay(now);
    const lastWeek = weekStartOf(addDays(lastEnd, -6)); // 마감이 지난 가장 최근 주
    let failed = 0;
    // 한 사람이 실패해도 나머지는 계속 — 실패는 세어 두고 cron_runs 에 false 로(다음 실행이 그 행을 다시 집는다)
    const attempt = async (what: string, fn: () => Promise<boolean>): Promise<boolean> => {
      try {
        return await fn();
      } catch (e) {
        failed++;
        this.log.error(`finalize ${what} failed: ${(e as Error).message}`);
        return false;
      }
    };
    const createdWeeks = await this.createMissingWeeks(lastWeek, attempt);

    const weeks = (await this.db.query(
      // 탈퇴한 사람은 건너뜀 — 기록을 지웠으니 지금 확정하면 0 이 '확정 숫자'로 남는다(확정 안 된 기간은 숫자 없이 둠, #90 리뷰)
      `SELECT w.user_id, w.week_start::text AS w FROM user_weeks w JOIN users u ON u.id = w.user_id
        WHERE w.finalized_at IS NULL AND w.week_start <= $1::date AND u.deleted_at IS NULL ORDER BY w.week_start, w.user_id LIMIT ${MAX_ROWS}`,
      [lastWeek],
    )) as { user_id: string; w: string }[];
    let doneWeeks = 0;
    for (const r of weeks) if (await attempt(`week ${r.w}`, () => this.finalizeWeek(r.user_id, r.w, now))) doneWeeks++; // 주 오름차순 — 앞 주의 저장 연속을 다음 주가 쓴다

    const periods = (await this.db.query(
      `SELECT p.id FROM member_periods p JOIN challenge_members m ON m.id = p.member_id JOIN users u ON u.id = m.user_id
        WHERE p.finalized_at IS NULL AND p.period_end - 7 <= $1::date AND u.deleted_at IS NULL ORDER BY p.period_end LIMIT ${MAX_ROWS}`, // 달은 세는 범위 끝이 말일 ±6일 — 넉넉히 집고 finalizePeriod 가 거름(#124)
      [lastEnd],
    )) as { id: string }[];
    let donePeriods = 0;
    for (const p of periods)
      if (await attempt(`period ${p.id}`, () => this.finalizePeriod(p.id, lastEnd, now))) donePeriods++;

    // 대결(#43): 기간 확정 뒤 — 팀원 확정 달성률로 점수, 끝남, 다음 주 줄. battles 소유라 그 서비스가 쓴다
    let doneBattles = 0;
    await attempt('battles', async () => ((doneBattles = await this.battles.finalizeWeek(lastWeek, now)), true));

    this.log.log(
      `finalize: new weeks ${createdWeeks}, weeks ${doneWeeks}, periods ${donePeriods}, battles ${doneBattles}, failed ${failed}`,
    );
    return { createdWeeks, weeks: doneWeeks, periods: donePeriods, battles: doneBattles, failed };
  }

  // 그 주에 앱을 안 연 사람도 주 행을 만든다(연속이 0으로 확정되고, 순위 분모가 생기게). 그 주가 끝나기 전에 가입했고 시간표가 있는 사람만.
  private async createMissingWeeks(
    weekStart: string,
    attempt: (what: string, fn: () => Promise<boolean>) => Promise<boolean>,
  ): Promise<number> {
    const users = (await this.db.query(
      `SELECT u.id, u.meals_as_gap FROM users u
        WHERE u.deleted_at IS NULL AND u.created_at < ($1::date + 7)::timestamp AT TIME ZONE 'Asia/Seoul'
          AND EXISTS (SELECT 1 FROM timetables t WHERE t.user_id = u.id AND t.is_default AND t.archived_at IS NULL)
          AND NOT EXISTS (SELECT 1 FROM user_weeks w WHERE w.user_id = u.id AND w.week_start = $1::date)`,
      [weekStart],
    )) as { id: string; meals_as_gap: boolean }[];
    let n = 0;
    for (const u of users)
      if (
        await attempt(
          `new week ${weekStart}`,
          async () => (await this.weeks.get(u.id, weekStart, u.meals_as_gap), true),
        )
      )
        n++;
    return n;
  }

  // 한 사람의 한 주: 채운 시간(겹침 합침, 틈까지) · 연속 · 최고 연속. 틈은 주 행에 이미 있는 값(이번 주만 다른 일정은 GET·PUT 때 gap_minutes 에 반영됨(#30), 근무표는 ④).
  private async finalizeWeek(userId: string, weekStart: string, now: Date): Promise<boolean> {
    const weekEnd = addDays(weekStart, 6);
    const deadline = deadlineOf(weekEnd);
    return this.db.transaction(async (em) => {
      const rows = (await em.query(
        'SELECT gap_minutes FROM user_weeks WHERE user_id = $1 AND week_start = $2 AND finalized_at IS NULL FOR UPDATE',
        [userId, weekStart],
      )) as { gap_minutes: number }[];
      if (rows.length === 0) return false; // 다른 호출이 먼저
      const range = msRange(weekStart, weekEnd);
      const recs = (await em.query(
        `SELECT started_at AS "startedAt", ended_at AS "endedAt", qty FROM records
          WHERE user_id = $1 AND deleted_at IS NULL AND ended_at IS NOT NULL AND COALESCE(changed_at, created_at) <= $2
            AND ended_at >= $3 AND started_at < $4`,
        [userId, deadline, new Date(range.startMs), new Date(range.endMs)],
      )) as { startedAt: Date; endedAt: Date; qty: number }[];
      const filled = Math.min(mergedMinutes(recs, range), rows[0].gap_minutes);
      const facts = await weekFacts(em, userId, weekStart, deadline);
      const streak = finalStreak(weekStart, facts.weeksWithRecords, facts.restWeeks, facts.stored);
      await em.query(
        'UPDATE user_weeks SET filled_minutes = $3, streak = $4, finalized_at = $5 WHERE user_id = $1 AND week_start = $2 AND finalized_at IS NULL',
        [userId, weekStart, filled, streak, now],
      );
      await em.query('UPDATE users SET best_streak = GREATEST(best_streak, $2) WHERE id = $1', [userId, streak]);
      return true;
    });
  }

  // 기간 목표 하나(주·달 같은 규칙): 마감까지 올라온 기록으로 진행 → 달성률. 목표 0이면 null.
  // 쉬어가기(#34): 쉰 주의 주 챌린지는 보류 = null(✓도 0%도 아님), 달 챌린지는 그 달 쉰 주만큼 줄인 목표로(aggregate.restAdjustedTarget). target 칸은 그대로 둔다.
  private async finalizePeriod(id: string, lastEnd: string, now: Date): Promise<boolean> {
    return this.db.transaction(async (em) => {
      const rows = (await em.query(
        `SELECT p.member_id, m.user_id, p.period_start::text AS start, p.period_end::text AS "end", p.target, p.min_session_minutes, c.measure, c.is_habit, c.period
           FROM member_periods p JOIN challenge_members m ON m.id = p.member_id JOIN challenges c ON c.id = m.challenge_id
          WHERE p.id = $1 AND p.finalized_at IS NULL FOR UPDATE OF p`,
        [id],
      )) as {
        member_id: string;
        user_id: string;
        start: string;
        end: string;
        target: number;
        min_session_minutes: number | null;
        measure: Measure;
        is_habit: boolean;
        period: Period;
      }[];
      const p = rows[0];
      if (!p) return false;
      const span = countRange(p.period, { start: p.start, end: p.end }); // 달 = 목요일 규칙 주(#124)
      if (span.end > lastEnd) return false; // 아직 마감 전(달의 마지막 주가 다음 달로 넘어감)
      const range = msRange(span.start, span.end);
      const recs = (await em.query(
        `SELECT started_at AS "startedAt", ended_at AS "endedAt", qty FROM records
          WHERE member_id = $1 AND deleted_at IS NULL AND ended_at IS NOT NULL AND COALESCE(changed_at, created_at) <= $2
            AND ended_at >= $3 AND started_at < $4`,
        [p.member_id, deadlineOf(span.end), new Date(range.startMs), new Date(range.endMs)],
      )) as { startedAt: Date; endedAt: Date; qty: number }[];
      const progress = progressOf(p.measure, p.is_habit, p.min_session_minutes, recs, range);
      const rest = new Set(
        (
          (await em.query(
            // 달은 목요일 기준이라 달 앞뒤 며칠 넘는 주까지 읽는다(어느 주가 그 달인지는 restAdjustedTarget 이 고름)
            `SELECT week_start::text AS w FROM user_weeks WHERE user_id = $1 AND is_rest AND week_start BETWEEN $2::date - 6 AND $3::date`,
            [p.user_id, p.start, p.end],
          )) as { w: string }[]
        ).map((r) => r.w),
      );
      const rate =
        p.period === 'week'
          ? rest.has(p.start)
            ? null
            : achievedRate(progress, p.target)
          : achievedRate(progress, restAdjustedTarget(p.target, p.start, p.end, rest));
      await em.query(
        'UPDATE member_periods SET achieved_rate = $2, finalized_at = $3 WHERE id = $1 AND finalized_at IS NULL',
        [id, rate === null ? null : rate.toFixed(4), now],
      );
      return true;
    });
  }
}

// 마감이 지난 가장 늦은 날(KST): 오늘 12:05 가 지났으면 어제, 아니면 그저께. 이 날 이전에 끝난 기간이 확정 대상.
// 5분 여유: 11:59:59 에 시작해 12:00 넘어 커밋된 기록(created_at 은 시작 시각)을 크론이 놓치지 않게(리뷰 10-26). 크론도 12:05 에 부른다.
const GRACE_MS = 5 * 60_000;
export function lastClosedDay(now: Date): string {
  const today = kstDate(now);
  return now.getTime() >= Date.parse(`${today}T12:00:00+09:00`) + GRACE_MS ? addDays(today, -1) : addDays(today, -2);
}
