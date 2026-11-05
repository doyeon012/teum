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

// 어떤 주가 속한 달 = 그 주 목요일이 든 달(주가 달을 걸치면 날이 더 많은 쪽, ISO 주와 같은 규칙).
// 만들기(오늘)·목록(월요일)·목표 고치기가 전부 이 하나로 '이번 달'을 잡아야 월초에 어긋나지 않는다(리뷰 10-25).
export function monthAnchorOf(weekStart: string): string {
  return addDays(weekStart, 3);
}

// 지금이 든 기간. 주는 이번 주, 달은 이번 주가 속한 달.
export function currentPeriod(period: Period, now: Date): PeriodRange {
  return periodForWeek(period, weekStartOf(kstDate(now)));
}

// 그 주에 해당하는 기간(주면 그 주, 달이면 그 주가 속한 달).
export function periodForWeek(period: Period, weekStart: string): PeriodRange {
  return period === 'week' ? periodOf('week', weekStart) : periodOf('month', monthAnchorOf(weekStart));
}

// 기록을 세는 범위(#124). 주는 그대로. 달은 그 달에 속한 주(목요일이 그 달인 주)의 첫 월요일 ~ 마지막 일요일 —
// 기록이 어느 달 기간에 붙는지(periodForWeek)와 같은 규칙이라, 달을 걸친 주(9/29~10/5)의 9/29 기록도 10월로 센다.
// 기간 행의 period_start·period_end 는 1일·말일 그대로(이름표). 세기·마감(deadlineOf)은 이 범위의 끝으로.
export function countRange(period: Period, range: PeriodRange): PeriodRange {
  if (period === 'week') return range;
  return monthSpan(range.start);
}

// 그 달(1일)의 목요일 규칙 주 범위 — 첫 월요일(목요일이 1일 이후) ~ 마지막 주 일요일(목요일이 말일 이전)
export function monthSpan(monthStart: string): PeriodRange {
  const monthEnd = addDays(`${nextMonth(monthStart)}-01`, -1);
  let first = weekStartOf(monthStart);
  if (addDays(first, 3) < monthStart) first = addDays(first, 7);
  let last = weekStartOf(monthEnd);
  if (addDays(last, 3) > monthEnd) last = addDays(last, -7);
  return { start: first, end: addDays(last, 6) };
}

// 경로 {week} 가 이번 주 또는 다음 주 월요일인지(이어하기 — 지난 주에 몰래 깔지 못하게).
export function isCurrentOrNextWeek(weekStart: string, now: Date): boolean {
  const cur = weekStartOf(kstDate(now));
  return weekStart === cur || weekStart === addDays(cur, 7);
}

// 경로 {start}: 그 기간의 시작일(주 = 월요일, 달 = 1일)이고, 이번 기간 또는 다음 기간만. 아니면 null.
// 범위를 두는 이유: 틈 계산이 그 주 행(user_weeks)을 만들어서 아무 날짜나 받으면 행이 끝없이 생기고, 지난 기간 목표를 몰래 고칠 수 있어서(리뷰 10-25).
export function parsePeriodStart(period: Period, raw: string, now: Date): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) return null;
  if (periodOf(period, raw).start !== raw) return null;
  const cur = currentPeriod(period, now);
  const next = periodOf(period, addDays(cur.end, 1)).start; // 달은 다음 달 1일(그 주 규칙으로 봐도 다음 달이 될 때 목록이 그걸 보여 준다)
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
