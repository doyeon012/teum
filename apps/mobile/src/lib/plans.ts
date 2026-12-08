// 틈 계획(#207) — 고르고 늘어놓기만. 저장 · 겹침 검사 · done 은 서버(GET/POST /plans).
import { hhmm } from './today-gaps.ts';
import { minutesKo } from './time.ts';

type PlanLike = { weekday: number; startMin: number; endMin: number; done: boolean };
type Span = { weekday: number; startMin: number; endMin: number };

const DAYS = ['월', '화', '수', '목', '금', '토', '일'];

// 홈 주인공 — 오늘 아직 안 했고 안 끝난 계획 중 가장 이른 것. now = 그 시간 안.
export function todayPlan<T extends PlanLike>(
  plans: T[],
  todayIdx: number,
  nowMin: number,
): { plan: T; now: boolean } | null {
  const plan = plans
    .filter((p) => p.weekday === todayIdx && !p.done && p.endMin > nowMin)
    .sort((a, b) => a.startMin - b.startMin)[0];
  return plan ? { plan, now: plan.startMin <= nowMin } : null;
}

// 틈 조각 안에서 새 계획이 들어갈 자리 — 그 조각에 이미 있는 계획 뒤부터 조각 끝까지. 다 찼으면 null
export function freeSpan(piece: Span, plans: Span[]): { startMin: number; endMin: number } | null {
  const inside = plans.filter(
    (p) => p.weekday === piece.weekday && p.startMin < piece.endMin && piece.startMin < p.endMin,
  );
  const startMin = inside.reduce((m, p) => Math.max(m, p.endMin), piece.startMin);
  return startMin < piece.endMin ? { startMin, endMin: piece.endMin } : null;
}

// '얼마나' 칩 — 30분 · 1시간 · 2시간 중 자리보다 짧은 것 + 전부
export function lengthOptions(avail: number): { label: string; minutes: number }[] {
  const out = [30, 60, 120].filter((m) => m < avail).map((m) => ({ label: minutesKo(m), minutes: m }));
  out.push({ label: out.length ? '틈 전부' : minutesKo(avail), minutes: avail });
  return out;
}

// '오늘 19:40' · '토 13:00'
export function planWhen(p: { weekday: number; startMin: number }, todayIdx: number | null): string {
  return `${p.weekday === todayIdx ? '오늘' : DAYS[p.weekday]} ${hhmm(p.startMin)}`;
}

// '2회 중 1회' · '2시간 중 30분' · 목표 없으면 한 것만
export function progressText(ch: { target: number | null; progress: number; count: boolean }): string {
  const f = (n: number) => (ch.count ? `${n}회` : minutesKo(n));
  return ch.target ? `${f(ch.target)} 중 ${f(ch.progress)}` : f(ch.progress);
}

// 챌린지마다 다음 계획 하나 — 안 한 것 중 오늘 이후(오늘은 안 끝난 것) 가장 이른 것. 챌린지 탭 줄 '계획 · 오늘 19:40'
export function nextPlanByChallenge<T extends PlanLike & { challengeId: string }>(
  plans: T[],
  todayIdx: number,
  nowMin: number,
): Map<string, T> {
  const out = new Map<string, T>();
  const ahead = plans
    .filter((p) => !p.done && (p.weekday > todayIdx || (p.weekday === todayIdx && p.endMin > nowMin)))
    .sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin);
  for (const p of ahead) if (!out.has(p.challengeId)) out.set(p.challengeId, p);
  return out;
}
