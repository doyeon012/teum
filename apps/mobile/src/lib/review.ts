// 15·20 회고 화면의 표시용 순수 함수. 숫자 계산은 서버(review/aggregate.ts) — 여기는 글자만.
// 문구 원칙(이슈 '지킬 것'): "흘려보낸"·"실패"·빨강 없음. 못 채운 건 '남은 양'이 아니라 사실(진행/목표)로만.
import type { components } from '@/api/schema';

type ReviewChallenge = components['schemas']['ReviewChallengeDto'];
type Outcome = 'carry' | 'stop';

export function addDaysIso(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

// "10월 19일 – 25일", 달이 바뀌면 "10월 27일 – 11월 2일"
export function weekRangeKo(start: string, end: string): string {
  const [, sm, sd] = start.split('-').map(Number);
  const [, em, ed] = end.split('-').map(Number);
  return sm === em ? `${sm}월 ${sd}일 – ${ed}일` : `${sm}월 ${sd}일 – ${em}월 ${ed}일`;
}

function isCount(ch: Pick<ReviewChallenge, 'measure' | 'isHabit'>): boolean {
  return ch.measure !== 'time' || ch.isHabit;
}

// 분 또는 회 → "1시간 30분" / "3회"
export function amountKo(
  ch: Pick<ReviewChallenge, 'measure' | 'isHabit'>,
  n: number,
  minutesKo: (m: number) => string,
): string {
  return isCount(ch) ? `${n}회` : minutesKo(n);
}

// 챌린지 결과 한 줄. 목표 있으면 "2시간 / 3시간", 다 채우면 "✓ 3시간", 목표 0이면 사실만 "1시간 기록". 달은 "달 목표" — 지난 달 회고일 수도 있어 '이번 달'이라 안 함.
export function resultLine(ch: ReviewChallenge, minutesKo: (m: number) => string): string {
  const amt = (n: number) => amountKo(ch, n, minutesKo);
  const prefix = ch.period === 'month' ? '달 목표 ' : '';
  if (ch.achievedRate === null) return `${prefix}${amt(ch.progress)} 기록`;
  if (ch.achievedRate >= 1) return `${prefix}✓ ${amt(ch.target)} 완료`;
  return `${prefix}${amt(ch.progress)} / ${amt(ch.target)}`;
}

// 목표 조정 이력(#33) — "3시간 → 2시간 30분 조정". 조정 안 했으면 null
export function adjustLine(
  ch: Pick<ReviewChallenge, 'measure' | 'isHabit' | 'target' | 'originalTarget'>,
  minutesKo: (m: number) => string,
): string | null {
  if (ch.originalTarget == null || ch.originalTarget === ch.target) return null;
  return `${amountKo(ch, ch.originalTarget, minutesKo)} → ${amountKo(ch, ch.target, minutesKo)} 조정`;
}

// 고르기 첫 값: 이미 골랐으면 그대로, 아니면 '여기까지'(스토리보드 15 — 안 고르면 서버도 stop).
export function initialChoices(challenges: ReviewChallenge[]): Record<string, Outcome> {
  return Object.fromEntries(challenges.filter((c) => c.choosable).map((c) => [c.id, c.outcome ?? 'stop']));
}

// 연속 한 줄. 첫 주는 "연속 1주 시작"(최고 줄 없음), 0이면 아무것도(조용히 다시 시작).
export function streakLine(streak: number, best: number, firstWeek: boolean): string | null {
  if (streak <= 0) return best > 0 ? `최고 ${best}주 연속` : null;
  if (firstWeek) return `연속 ${streak}주 시작`;
  return streak >= best ? `${streak}주 연속 · 최고 기록` : `${streak}주 연속 · 최고 ${best}주`;
}
