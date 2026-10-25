// 기간(주·달)과 틈 계산의 순수 함수. DB 를 모른다(코드설계 2-3). 서버가 유일한 계산 주체 — 폰의 % 표시용 어림도 응답에 실어 보낸다.
import { addDays, kstDate, weekStartOf } from '../common/kst.js';
import type { Measure, Period } from './challenge.entity.js';

export type PeriodRange = { start: string; end: string };

// 그 날짜가 든 기간. 주 = 월~일(KST), 달 = 1일~말일.
export function periodOf(period: Period, date: string): PeriodRange {
  if (period === 'week') {
    const start = weekStartOf(date);
    return { start, end: addDays(start, 6) };
  }
  const start = `${date.slice(0, 7)}-01`;
  return { start, end: addDays(`${nextMonth(start)}-01`, -1) };
}

export function currentPeriod(period: Period, now: Date): PeriodRange {
  return periodOf(period, kstDate(now));
}

// 경로 {start}: 그 기간의 시작일(주 = 월요일, 달 = 1일)이고, 이번 기간 또는 다음 기간만. 아니면 null.
// 범위를 두는 이유: 틈 계산이 그 주 행(user_weeks)을 만들어서 아무 날짜나 받으면 행이 끝없이 생기고, 지난 기간 목표를 몰래 고칠 수 있어서(리뷰 10-25).
export function parsePeriodStart(period: Period, raw: string, now: Date): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) return null;
  if (periodOf(period, raw).start !== raw) return null;
  const cur = currentPeriod(period, now);
  const next = periodOf(period, addDays(cur.end, 1)).start;
  return raw === cur.start || raw === next ? raw : null;
}

function nextMonth(start: string): string {
  const y = Number(start.slice(0, 4));
  const m = Number(start.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

export function daysIn(range: PeriodRange): number {
  return (Date.parse(`${range.end}T00:00:00Z`) - Date.parse(`${range.start}T00:00:00Z`)) / 86_400_000 + 1;
}

// 그 기간의 틈(분). 주는 주 행의 틈 그대로. 달은 아직 월 틈 계산이 없어 이번 주 틈 × (그 달 날수 / 7) 로 어림(10-25 결정, ④ 월간에서 정확히).
export function periodGap(period: Period, weekGapMinutes: number, range: PeriodRange): number {
  return period === 'week' ? weekGapMinutes : Math.round((weekGapMinutes * daysIn(range)) / 7);
}

// 목표가 틈을 얼마나 쓰는지(분). 습관은 0, 횟수만은 길이를 몰라 0.
export function gapUse(measure: Measure, isHabit: boolean, target: number, minSessionMinutes: number | null): number {
  if (isHabit) return 0;
  if (measure === 'time') return target;
  if (measure === 'count_min') return target * (minSessionMinutes ?? 0);
  return 0;
}
