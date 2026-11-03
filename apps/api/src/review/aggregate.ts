// 집계의 유일한 정의(코드설계 2-5). 기록 목록 → 진행(달성) · 채운 시간(겹침 합침) · 연속. DB 를 모르는 순수 함수.
// 확정 전 화면(/today · 회고)도 확정 크론도 전부 여기를 부른다 — 틈이 weeks/gap.ts 하나인 것과 같은 원칙.
// 규칙(기획노트 10-21): 기간 경계로 자름 · 횟수는 끝난 시각 쪽에 · 5분 단위 · 습관은 0분 1회.
import { addDays, weekStartOf } from '../common/kst.js';
import type { Measure } from '../challenges/challenge.entity.js';

export type Rec = { startedAt: Date; endedAt: Date; qty: number };
export type MsRange = { startMs: number; endMs: number }; // [start, end)

const MIN_MS = 60_000;

// KST 날짜 범위('YYYY-MM-DD' ~ 'YYYY-MM-DD', 둘 다 포함) → 시각 범위
export function msRange(start: string, end: string): MsRange {
  return { startMs: Date.parse(`${start}T00:00:00+09:00`), endMs: Date.parse(`${addDays(end, 1)}T00:00:00+09:00`) };
}

export function durationMinutes(r: Rec): number {
  return Math.round((r.endedAt.getTime() - r.startedAt.getTime()) / MIN_MS);
}

// 기록 하나가 그 범위 안에서 차지하는 분(경계로 자름)
export function clippedMinutes(r: Rec, range: MsRange): number {
  const s = Math.max(r.startedAt.getTime(), range.startMs);
  const e = Math.min(r.endedAt.getTime(), range.endMs);
  return e > s ? Math.round((e - s) / MIN_MS) : 0;
}

// 여러 기록이 그 범위 안에서 덮는 분 — 겹침은 한 번만(채움률·남은 틈용)
export function mergedMinutes(recs: Rec[], range: MsRange): number {
  const spans = recs
    .map((r) => [Math.max(r.startedAt.getTime(), range.startMs), Math.min(r.endedAt.getTime(), range.endMs)] as [number, number])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cur: [number, number] | null = null;
  for (const [s, e] of spans) {
    if (cur && s <= cur[1]) cur[1] = Math.max(cur[1], e);
    else {
      if (cur) total += cur[1] - cur[0];
      cur = [s, e];
    }
  }
  if (cur) total += cur[1] - cur[0];
  return Math.round(total / MIN_MS);
}

function endedIn(r: Rec, range: MsRange): boolean {
  const t = r.endedAt.getTime();
  return t >= range.startMs && t < range.endMs;
}

// 챌린지 하나의 그 기간 진행. 시간 = 잘라서 더한 분, 횟수·습관 = 끝난 시각이 기간 안인 qty 합, 횟수+최소 = 그중 길이가 최소 이상인 것만.
export function progressOf(measure: Measure, isHabit: boolean, minSessionMinutes: number | null, recs: Rec[], range: MsRange): number {
  if (measure === 'time' && !isHabit) return recs.reduce((a, r) => a + clippedMinutes(r, range), 0);
  const min = measure === 'count_min' ? (minSessionMinutes ?? 0) : 0;
  return recs.filter((r) => endedIn(r, range) && durationMinutes(r) >= min).reduce((a, r) => a + r.qty, 0);
}

// "방금 끝" 길이 추정(분): 1회 최소 → 최근 3번 평균(5분 단위) → 30분. 습관·횟수만은 0.
export function estimateMinutes(measure: Measure, isHabit: boolean, minSessionMinutes: number | null, recentDurations: number[]): number {
  if (isHabit || measure === 'count') return 0;
  if (measure === 'count_min' && minSessionMinutes) return minSessionMinutes;
  const last = recentDurations.slice(0, 3).filter((d) => d > 0);
  if (last.length === 0) return 30;
  return Math.max(5, Math.round(last.reduce((a, b) => a + b, 0) / last.length / 5) * 5);
}

// 기간 마감 = 끝난 다음 날 12:00 KST(주 = 월 12:00, 달 = 다음 달 1일 12:00). 이 시각 뒤에 올라온 기록(created_at)은 확정 숫자에 안 센다 — 크론이 늦게 돌아도 결과가 같게(API 3-3).
export function deadlineOf(periodEnd: string): Date {
  return new Date(`${addDays(periodEnd, 1)}T12:00:00+09:00`);
}

// 달성률 0~1. 목표가 0(정하지 않음·습관 0분)이면 null — 숫자도 ✓도 없이 사실만 보여 준다(10-26 결정).
export function achievedRate(progress: number, target: number): number | null {
  if (target <= 0) return null;
  return Math.min(1, progress / target);
}

// 그 주에서 끝나는 연속(그 주 포함). 확정된 주를 만나면 그 저장값에 더하고 멈춘다 — 확정 뒤 숫자가 늦은 기록에 흔들리지 않게.
// 쉬어간 주는 건너뛴다(끊기지 않고 멈춤 — is_rest 는 PUT /weeks/{w}/rest, #34). 기록 있는 주 = 끝난 시각이 그 주 안인 기록이 하나라도.
export function streakEndingAt(weekStart: string, weeksWithRecords: Set<string>, restWeeks: Set<string> = new Set(), stored: Map<string, number> = new Map()): number {
  let week = weekStart;
  let n = 0;
  for (let i = 0; i < 520; i++) {
    const s = stored.get(week);
    if (s !== undefined) return n + s;
    if (restWeeks.has(week)) {
      week = addDays(week, -7);
      continue;
    }
    if (!weeksWithRecords.has(week)) break;
    n++;
    week = addDays(week, -7);
  }
  return n;
}

// 화면에 보이는 연속: 이번 주에 아직 기록이 없으면 지난 주부터 센다(끊긴 게 아니라 아직 안 한 것).
export function streakWeeks(currentWeekStart: string, weeksWithRecords: Set<string>, restWeeks: Set<string> = new Set(), stored: Map<string, number> = new Map()): number {
  const from = weeksWithRecords.has(currentWeekStart) ? currentWeekStart : addDays(currentWeekStart, -7);
  return streakEndingAt(from, weeksWithRecords, restWeeks, stored);
}

// 확정 크론의 그 주 연속: 쉬어감 → 지난 연속 그대로, 기록 ≥1 → 지난 연속 + 1, 아니면 0(조용히 다시 1부터 — 최고 연속은 users.best_streak 에 남는다).
export function finalStreak(weekStart: string, weeksWithRecords: Set<string>, restWeeks: Set<string>, stored: Map<string, number>): number {
  const prev = streakEndingAt(addDays(weekStart, -7), weeksWithRecords, restWeeks, stored);
  if (restWeeks.has(weekStart)) return prev;
  return weeksWithRecords.has(weekStart) ? prev + 1 : 0;
}

// 그 달에 속한 주(월요일들) — 목요일이 그 달에 든 주(challenges/period.ts monthAnchorOf 와 같은 규칙). 달은 4주 또는 5주.
export function weeksOfMonth(monthStart: string, monthEnd: string): string[] {
  let w = weekStartOf(monthStart);
  if (addDays(w, 3) < monthStart) w = addDays(w, 7);
  const out: string[] = [];
  for (; addDays(w, 3) <= monthEnd; w = addDays(w, 7)) out.push(w);
  return out;
}

// 쉬어가기(#34): 주 챌린지는 그 주 보류(달성률 없음 — 여기 말고 부르는 쪽이 null), 달 챌린지는 그 달 주 중 쉰 주만큼 목표를 줄인다(4주 중 1주 → 75%).
// 다 쉬면 0 → 달성률 null(목표 없음과 같게). 반올림은 정수(분·회). 확정 크론·회고·오늘·그룹이 전부 이걸로.
export function restAdjustedTarget(target: number, monthStart: string, monthEnd: string, restWeeks: Set<string>): number {
  const weeks = weeksOfMonth(monthStart, monthEnd);
  const rest = weeks.filter((w) => restWeeks.has(w)).length;
  if (rest === 0 || weeks.length === 0) return target;
  return Math.round((target * (weeks.length - rest)) / weeks.length);
}
