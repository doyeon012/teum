import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Measure } from '../challenges/challenge.entity.js';
import { monthSpan } from '../challenges/period.js';
import { monthRange } from '../monthly-goals/month.js';
import type { GoalUnit } from '../monthly-goals/monthly-goals.dto.js';
import { achievedRate, deadlineOf, msRange, progressOf, restAdjustedTarget, type MsRange, type Rec } from './aggregate.js';
import type { MonthReviewDto } from './month-review.dto.js';

// 월 회고(#37, 화면 17 위쪽·15 월 마지막 주). 집계 모듈이라 읽기 전용 SQL(코드설계 2장).
// 월 목표 합계: 그 목표에 연결된 기간 목표(member_periods.monthly_goal_id)의 기록을, 그 기간 ∩ 그 달 날짜로 잘라 더한다
//   — '기록은 날짜 기준으로 각 달에'(기획노트). 시간 챌린지는 분, 횟수·습관은 회로 따로. 숫자 규칙은 aggregate.ts 그대로.
// 마감(다음 달 1일 12:00) 뒤에 올라온 기록은 안 센다 — 확정 숫자와 같게.
@Injectable()
export class MonthReviewService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async get(userId: string, month: string, now = new Date()): Promise<MonthReviewDto> {
    const m = monthRange(month);
    const span = monthSpan(m.start); // 세는 범위 = 목요일 규칙 주(#124) — 달을 걸친 주도 통째로 이 달(주 기간 연결 규칙과 같음)
    const mo = msRange(span.start, span.end);
    const deadline = deadlineOf(span.end);

    const goals = (await this.db.query(
      `SELECT id, sentence, target, unit, done_at FROM monthly_goals WHERE user_id = $1 AND month = $2::date ORDER BY created_at`,
      [userId, m.start],
    )) as { id: string; sentence: string; target: number | null; unit: GoalUnit | null; done_at: Date | null }[];
    const links = goals.length
      ? ((await this.db.query(
          `SELECT p.monthly_goal_id AS goal, p.member_id, p.period_start::text AS start, p.period_end::text AS "end", p.min_session_minutes,
                  c.name, c.measure, c.is_habit, c.created_at
             FROM member_periods p JOIN challenge_members cm ON cm.id = p.member_id AND cm.user_id = $1 JOIN challenges c ON c.id = cm.challenge_id
            WHERE p.monthly_goal_id = ANY($2::uuid[])`,
          [userId, goals.map((g) => g.id)],
        )) as { goal: string; member_id: string; start: string; end: string; min_session_minutes: number | null; name: string; measure: Measure; is_habit: boolean; created_at: Date }[])
      : [];

    // 그 달 달 챌린지
    const monthPeriods = (await this.db.query(
      `SELECT c.id, c.name, c.measure, c.is_habit, p.member_id, p.target, p.min_session_minutes, p.achieved_rate, p.finalized_at
         FROM member_periods p JOIN challenge_members cm ON cm.id = p.member_id AND cm.user_id = $1 JOIN challenges c ON c.id = cm.challenge_id
        WHERE c.period = 'month' AND p.period_start = $2::date ORDER BY c.created_at`,
      [userId, m.start],
    )) as { id: string; name: string; measure: Measure; is_habit: boolean; member_id: string; target: number; min_session_minutes: number | null; achieved_rate: string | null; finalized_at: Date | null }[];

    const members = [...new Set([...links.map((l) => l.member_id), ...monthPeriods.map((p) => p.member_id)])];
    const recs = members.length
      ? ((await this.db.query(
          `SELECT member_id, started_at, ended_at, qty FROM records
            WHERE member_id = ANY($1::uuid[]) AND deleted_at IS NULL AND ended_at IS NOT NULL AND COALESCE(changed_at, created_at) <= $2
              AND ended_at >= $3 AND started_at < $4`,
          [members, deadline, new Date(mo.startMs), new Date(mo.endMs)],
        )) as { member_id: string; started_at: Date; ended_at: Date; qty: number }[])
      : [];
    const byMember = new Map<string, Rec[]>();
    for (const r of recs) byMember.set(r.member_id, [...(byMember.get(r.member_id) ?? []), { startedAt: r.started_at, endedAt: r.ended_at, qty: r.qty }]);

    const restWeeks = new Set(
      ((await this.db.query(`SELECT week_start::text AS w FROM user_weeks WHERE user_id = $1 AND is_rest AND week_start BETWEEN $2::date - 6 AND $3::date`, [
        userId,
        m.start,
        m.end,
      ])) as { w: string }[]).map((r) => r.w),
    );

    return {
      month,
      finalized: now.getTime() >= deadline.getTime(),
      goals: goals.map((g) => {
        const mine = links.filter((l) => l.goal === g.id).sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
        let minutes = 0;
        let count = 0;
        for (const l of mine) {
          const range = clip(msRange(l.start, l.end), mo);
          if (!range) continue;
          const n = progressOf(l.measure, l.is_habit, l.min_session_minutes, byMember.get(l.member_id) ?? [], range);
          if (l.measure === 'time' && !l.is_habit) minutes += n;
          else count += n;
        }
        return { id: g.id, sentence: g.sentence, target: g.target, unit: g.unit, doneAt: g.done_at, minutes, count, challenges: [...new Set(mine.map((l) => l.name))] };
      }),
      challenges: monthPeriods.map((p) => {
        const target = restAdjustedTarget(p.target, m.start, m.end, restWeeks);
        const progress = progressOf(p.measure, p.is_habit, p.min_session_minutes, byMember.get(p.member_id) ?? [], mo);
        const rate = p.finalized_at ? (p.achieved_rate === null ? null : Number(p.achieved_rate)) : achievedRate(progress, target);
        return { id: p.id, name: p.name, measure: p.measure, isHabit: p.is_habit, target, progress, achievedRate: rate };
      }),
    };
  }
}

function clip(a: MsRange, b: MsRange): MsRange | null {
  const r = { startMs: Math.max(a.startMs, b.startMs), endMs: Math.min(a.endMs, b.endMs) };
  return r.endMs > r.startMs ? r : null;
}

