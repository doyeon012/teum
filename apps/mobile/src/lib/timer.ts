// 타이머 표시용(코드설계 2-3 — 판단은 서버). 경과는 서버 시각 기준: 폰 지금 + (server_now − 받았을 때 폰 시각) − 시작.
// 폰 시계가 몇 분 틀려도 두 기기의 '진행 중'이 같은 숫자가 된다.
import { minutesShort } from './time.ts';

export const STALE_MS = 6 * 3_600_000; // 이만큼 켜져 있으면 끄는 걸 잊은 걸로 보고 24번 시트(스토리보드 24번)
export const MAX_MINUTES = 1440; // 서버가 24시간 넘는 기록을 422 TIMER_TOO_LONG 으로 막는다

// GET /today 를 받은 순간 서버 시각과 폰 시각의 차이(ms). server_now 가 없으면 0(폰 시계 그대로)
export function clockOffset(serverNow: string | undefined, localNow: number): number {
  const t = serverNow ? Date.parse(serverNow) : NaN;
  return Number.isNaN(t) ? 0 : t - localNow;
}

export function elapsedMs(startedAt: string, offsetMs: number, localNow: number): number {
  return Math.max(0, localNow + offsetMs - Date.parse(startedAt));
}

export const MIN_KEEP_MS = 60_000; // 이보다 짧게 켰다 끈 타이머는 실수로 보고 기록을 안 남긴다(폰만 판단, 서버는 0분도 받음 — 11-02)

// 끄는 걸 잊은 타이머(6시간~): 48시간 전엔 "26시간째", 그 뒤엔 "10일째" — 줄·24번 시트 같은 말(11-02)
export function staleText(ms: number): string {
  const h = Math.floor(ms / 3_600_000);
  return h < 48 ? `${h}시간째` : `${Math.floor(h / 24)}일째`;
}

// 1시간 전엔 초까지 "12:34", 6시간 전엔 "3h 50m", 그 뒤엔 staleText(스토리보드 9·24번)
export function elapsedText(ms: number): string {
  if (ms >= STALE_MS) return staleText(ms);
  const s = Math.floor(ms / 1000);
  if (s < 3600) return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  return minutesShort(Math.floor(s / 60));
}

// 24번 시트가 미리 채우는 길이: 서버 추정("방금 끝"과 같은 규칙)을 켜져 있던 시간과 24시간 안으로
export function staleMinutes(estimateMinutes: number, elapsed: number): number {
  const cap = Math.min(Math.floor(elapsed / 60_000), MAX_MINUTES);
  return Math.max(0, Math.min(estimateMinutes, cap));
}

// 지난 주 월요일 0시(KST) 전에 켠 타이머 — 서버는 지난 주보다 옛날 기록을 400 으로 막으니 24번은 '지우기'만(11-02).
// 끝 시각 기준으로 하면 길이를 하루 가깝게 늘려야 저장되는 가짜 기록이 생겨서 시작 기준(리뷰 11-02)
export function tooOldToSave(startedAt: string, weekStart: string): boolean {
  const lastWeekStart = Date.parse(`${weekStart}T00:00:00+09:00`) - 7 * 86_400_000;
  return Date.parse(startedAt) < lastWeekStart;
}
