// 오늘 비는 구간 표시용(#96) — 계산(구간·채운 분)은 서버 /today 가 하고, 여기선 글자와 '지금/지남'만.
export type GapState = 'past' | 'now' | 'later';

const BUNDLE_KO: Record<string, string> = { commute: '출퇴근', lunch: '점심', evening: '저녁', weekend: '주말', other: '' };

// 분(그날 0시부터) → "07:30". 1440 은 "24:00"
export function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

export function bundleKo(bundle: string): string {
  return BUNDLE_KO[bundle] ?? '';
}

export function gapState(p: { startMin: number; endMin: number }, nowMin: number): GapState {
  if (nowMin >= p.endMin) return 'past';
  if (nowMin >= p.startMin) return 'now';
  return 'later';
}

// 서버 시각 기준 KST 오늘 'YYYY-MM-DD' — 받은 화면의 날짜와 다르면(자정 넘김·어제 캐시) 구간을 '오늘'로 보여 주지 않는다(리뷰 11-02)
export function kstToday(localNow: number, offsetMs: number): string {
  return new Date(localNow + offsetMs + 9 * 3_600_000).toISOString().slice(0, 10);
}

// 서버 시각 기준 KST 지금(그날 0시부터 분)
export function kstNowMin(localNow: number, offsetMs: number): number {
  return Math.floor((localNow + offsetMs + 9 * 3_600_000) / 60_000) % 1440;
}
