// 월간 목표(#37) 표시용. '이번 달' = 이번 주 목요일이 든 달 — 서버 monthly-goals/month.ts 와 같은 규칙(월초에 어긋나지 않게).
import { minutesKo } from './time.ts';

export function monthOfWeek(weekStart: string): string {
  const d = new Date(`${weekStart}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3);
  return d.toISOString().slice(0, 7);
}

export function shiftMonth(month: string, n: number): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7)) - 1 + n;
  const yy = y + Math.floor(m / 12);
  return `${yy}-${String((((m % 12) + 12) % 12) + 1).padStart(2, '0')}`;
}

// '2026-11' → '11월'
export function monthLabel(month: string): string {
  return `${Number(month.slice(5, 7))}월`;
}

// 그 주가 그 달의 마지막 주인지 — 다음 주 목요일이 다른 달이면(월 회고 + 다음 달 목표를 물을 때)
export function isLastWeekOfMonth(weekStart: string): boolean {
  const next = new Date(`${weekStart}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 7);
  return monthOfWeek(next.toISOString().slice(0, 10)) !== monthOfWeek(weekStart);
}

// 목표 숫자 '10시간' · '8회' · 없으면 null
export function goalTargetText(target: number | null, unit: 'minutes' | 'count' | null): string | null {
  if (target == null || unit == null) return null;
  return unit === 'minutes' ? minutesKo(target) : `${target}회`;
}

// 쌓인 것 한 줄 — '11시간 · 헬스 6회'처럼 분·회를 있는 것만. 둘 다 0 이면 '아직 쌓인 기록 없음'
export function stackedText(minutes: number, count: number): string {
  const parts = [minutes > 0 ? minutesKo(minutes) : null, count > 0 ? `${count}회` : null].filter(Boolean);
  return parts.length ? parts.join(' · ') : '아직 쌓인 기록 없음';
}

// 월 회고 목표 한 줄 — 숫자 목표가 있으면 그 단위로 '30분 / 10시간'(다른 단위 기록은 ' · 3회'로 덧붙임), 없으면 쌓인 것만
export function goalProgressText(minutes: number, count: number, target: number | null, unit: 'minutes' | 'count' | null): string {
  const goal = goalTargetText(target, unit);
  if (!goal) return stackedText(minutes, count);
  const main = unit === 'minutes' ? minutesKo(minutes) : `${count}회`;
  const other = unit === 'minutes' ? (count > 0 ? `${count}회` : null) : minutes > 0 ? minutesKo(minutes) : null;
  return `${main} / ${goal}${other ? ` · ${other}` : ''}`;
}
