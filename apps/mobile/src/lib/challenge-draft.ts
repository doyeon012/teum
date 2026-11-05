// 챌린지 만들기(13번)의 표시용 계산. 저장·OVER_GAP 판단은 서버(코드설계 2-3) — 여기는 입력하는 동안 보여 주는 숫자만.
// 숫자는 서버 period.ts 와 같은 식을 쓴다(달 틈 어림 = 이번 주 틈 × 날수 / 7).
import type { components } from '@/api/schema';

export type Measure = components['schemas']['CreateChallengeDto']['measure'];
export type Period = components['schemas']['CreateChallengeDto']['period'];

export const MEASURE_LABEL: Record<Measure, string> = { time: '총 시간', count: '횟수', count_min: '횟수 + 최소' };
export const PERIOD_LABEL: Record<Period, string> = { week: '이번 주', month: '이번 달' };

// 언제(when_hint, #124) — 틈 묶음(출퇴근·저녁·주말)과 같은 이름. 지금 그 묶음의 틈이면 오늘 화면이 '제안 한 줄'로 이 챌린지를 권함. 없으면 아무 때나
export type WhenHint = 'commute' | 'evening' | 'weekend';
export const WHEN_LABEL: Record<WhenHint, string> = { commute: '출퇴근', evening: '저녁', weekend: '주말' };

// 틈 기준 추천 범위(분): 이번 주 틈의 10%~15%, 30분 단위로 반올림(10-25 결정). 최소 30분.
// 예) 틈 26시간 → 2시간 30분 ~ 4시간. 달은 달 틈 어림에 같은 비율.
export function recommendRange(periodGapMinutes: number): [number, number] {
  const to30 = (m: number) => Math.max(30, Math.round(m / 30) * 30);
  return [to30(periodGapMinutes * 0.1), to30(periodGapMinutes * 0.15)];
}

// 그 달 날수(KST 오늘 기준 'YYYY-MM-DD')
export function daysInMonthOf(today: string): number {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function periodGapEstimate(period: Period, weekGapMinutes: number, today: string): number {
  return period === 'week'
    ? weekGapMinutes
    : Math.round((weekGapMinutes * daysInMonthOf(monthStartOfWeek(kstMondayOf(today)))) / 7);
}

// 목표가 틈을 얼마나 쓰는지(분). 서버 gapUse 와 같음: 습관 0, 횟수만은 길이를 몰라 0.
export function gapUse(measure: Measure, isHabit: boolean, target: number, minSessionMinutes: number | null): number {
  if (isHabit) return 0;
  if (measure === 'time') return target;
  if (measure === 'count_min') return target * (minSessionMinutes ?? 0);
  return 0;
}

// "이번 주 틈의 12%" 의 숫자. 틈이 0이면 null(나눌 수 없음 — 문구를 숨긴다).
export function percentOfGap(useMinutes: number, gapMinutes: number): number | null {
  if (gapMinutes <= 0) return null;
  return Math.round((useMinutes / gapMinutes) * 100);
}

// 시간 목표 ± 단위: 1시간 미만은 10분, 그 위는 30분 — 작은 목표도 고를 수 있게
export function timeStep(current: number, dir: 1 | -1): number {
  const step = (dir > 0 ? current : current - 1) < 60 ? 10 : 30;
  return Math.max(0, Math.min(44_640, current + dir * step));
}

// 오늘이 든 주의 월요일(KST). 서버 weekStartOf 와 같은 규칙.
export function kstMondayOf(today: string): string {
  const d = new Date(`${today}T00:00:00Z`);
  const dow = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() + (dow === 0 ? -6 : 1 - dow));
  return d.toISOString().slice(0, 10);
}

// 그 주가 속한 달의 1일 = 그 주 목요일이 든 달(서버 period.ts monthAnchorOf 와 같은 규칙, 10-25).
export function monthStartOfWeek(weekStart: string): string {
  const d = new Date(`${weekStart}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3);
  return `${d.toISOString().slice(0, 7)}-01`;
}

export function kstToday(now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
}
