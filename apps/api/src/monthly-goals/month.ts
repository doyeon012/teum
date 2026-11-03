// 월 키 'YYYY-MM' 계산(순수). '이번 달' = 이번 주 목요일이 든 달 — challenges/period.ts monthAnchorOf 와 같은 규칙(월초에 어긋나지 않게).
import { addDays, kstWeekStart } from '../common/kst.js';

export function monthOfWeek(weekStart: string): string {
  return addDays(weekStart, 3).slice(0, 7);
}

export function currentMonth(now: Date): string {
  return monthOfWeek(kstWeekStart(now));
}

export function shiftMonth(month: string, n: number): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7)) - 1 + n;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}-${String(mm + 1).padStart(2, '0')}`;
}

export function isMonthKey(raw: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(raw);
}

// 'YYYY-MM' → 그 달 1일 · 말일
export function monthRange(month: string): { start: string; end: string } {
  const start = `${month}-01`;
  return { start, end: addDays(`${shiftMonth(month, 1)}-01`, -1) };
}
