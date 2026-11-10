import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { addDays, kstWeekStart } from '../common/kst.js';
import { currentMonth, monthRange } from '../monthly-goals/month.js';
import { mergedMinutes, msRange, type Rec, weeksOfMonth, finalStreak } from './aggregate.js';
import { weekFacts } from './facts.js';
import type { MyStatsDto, WeekRateDto } from './stats.dto.js';

// 설정 프로필 카드 '나의 한 달'(#155) — 이번 달 채운 시간 · 평균 채움 · 연속 · 최근 6주 채움률. 집계 모듈 읽기 전용 SQL.
// 주마다 채운 시간 = 확정이면 filled_minutes, 전이면 그 주 기록 겹침 합침(틈까지) — 순위(rankings)와 같은 규칙. 쉰 주는 비율 null.
@Injectable()
export class StatsService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async me(userId: string, now = new Date()): Promise<MyStatsDto> {
    const cur = kstWeekStart(now);
    const month = currentMonth(now);
    const mr = monthRange(month);
    const monthWeeks = weeksOfMonth(mr.start, mr.end).filter((w) => w <= cur);
    const recent = Array.from({ length: 6 }, (_, i) => addDays(cur, -7 * (5 - i)));
    const weeks = [...new Set([...monthWeeks, ...recent])].sort();
    const rows = (await this.db.query(
      `SELECT week_start::text AS w, gap_minutes, is_rest, filled_minutes, finalized_at FROM user_weeks
        WHERE user_id = $1 AND week_start = ANY($2::date[])`,
      [userId, weeks],
    )) as {
      w: string;
      gap_minutes: number | null;
      is_rest: boolean;
      filled_minutes: number | null;
      finalized_at: Date | null;
    }[];
    const open = rows.filter((r) => !r.finalized_at && !r.is_rest);
    const recs = open.length
      ? ((await this.db.query(
          `SELECT started_at AS "startedAt", ended_at AS "endedAt", qty FROM records
            WHERE user_id = $1 AND deleted_at IS NULL AND ended_at IS NOT NULL AND ended_at >= $2 AND started_at < $3`,
          [
            userId,
            new Date(msRange(weeks[0], weeks[0]).startMs),
            new Date(msRange(weeks[0], addDays(weeks.at(-1) as string, 6)).endMs),
          ],
        )) as Rec[])
      : [];
    const filledOf = (w: string): { filled: number; gap: number; rest: boolean } | null => {
      const r = rows.find((x) => x.w === w);
      if (!r || !r.gap_minutes) return null;
      if (r.is_rest) return { filled: 0, gap: r.gap_minutes, rest: true };
      const f = r.finalized_at ? (r.filled_minutes ?? 0) : mergedMinutes(recs, msRange(w, addDays(w, 6)));
      return { filled: Math.min(f, r.gap_minutes), gap: r.gap_minutes, rest: false };
    };

    let monthFilled = 0;
    let gapSum = 0;
    for (const w of monthWeeks) {
      const x = filledOf(w);
      if (!x || x.rest) continue;
      monthFilled += x.filled;
      gapSum += x.gap;
    }
    const recentRates: WeekRateDto[] = recent.map((w) => {
      const x = filledOf(w);
      return { weekStart: w, rate: x && !x.rest ? Math.min(1, x.filled / x.gap) : null };
    });
    const facts = await weekFacts(this.db, userId, cur, now); // 지금까지 올라온 기록으로(홈 streakWeeks 와 같은 뜻)
    return {
      month,
      monthFilledMinutes: monthFilled,
      monthRate: gapSum > 0 ? Math.min(1, monthFilled / gapSum) : null,
      streakWeeks: finalStreak(cur, facts.weeksWithRecords, facts.restWeeks, facts.stored),
      recent: recentRates,
    };
  }
}
