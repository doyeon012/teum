import { minutesShort } from './time.ts';


// 이번 주 탭(#149, 시안 v2) — 고른 날 규칙. 오늘은 홈 몫이라 처음엔 내일(일요일이면 오늘).
export function defaultDay(todayIdx: number | null): number {
  if (todayIdx === null || todayIdx < 0) return 0; // 아직 안 온 주
  if (todayIdx > 6) return 6;
  return Math.min(todayIdx + 1, 6);
}

// 0=월 기준 그 주 안 오늘 칸(주 밖이면 -1 또는 7 이상)
export function dayIndex(weekStart: string, date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${weekStart}T00:00:00Z`)) / 86_400_000);
}

const NAMES = ['월', '화', '수', '목', '금', '토', '일'];
export function dayLabel(idx: number, todayIdx: number | null): string {
  if (idx === todayIdx) return '오늘';
  if (todayIdx !== null && idx === todayIdx + 1) return '내일';
  return `${NAMES[idx]}요일`;
}

// 요일 머리 아래 좁은 칸 숫자(UI방향 '좁은 칸만 7h 40m'): 270 → '4h30m', 15 → '15m', 0 → '–'.
// 소수(4.5h)는 15분이 '0.3h'로 읽혀서 안 쓴다(#165). 칸이 좁아 띄어쓰기는 뺀다.
export function hoursShort(min: number): string {
  if (min <= 0) return '–';
  return minutesShort(min).replace(' ', '');
}

// 한 주 지도(#168) — 세로 축 범위. 틈 조각이 든 시간만 보이게: 기본 7~24시, 조각이 더 이르면 그 정시부터.
export function mapHours(pieces: { startMin: number; endMin: number }[]): { from: number; to: number } {
  const first = pieces.reduce((m, p) => Math.min(m, p.startMin), 7 * 60);
  const last = pieces.reduce((m, p) => Math.max(m, p.endMin), 22 * 60);
  return { from: Math.floor(first / 60), to: Math.min(24, Math.ceil(last / 60)) };
}

// 남은 날 — 오늘 포함(주 밖이면 7 · 0)
export function daysLeft(todayIdx: number | null): number {
  if (todayIdx === null || todayIdx < 0) return 7;
  return Math.max(0, 7 - todayIdx);
}
