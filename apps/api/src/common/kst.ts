// KST 날짜 문자열 'YYYY-MM-DD'. 날짜 계산에 Date 를 들고 다니지 않는다(코드설계 2-3) — 여기서만 변환.
const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
const DAY_MS = 86_400_000;

export function kstDate(at: Date): string {
  return fmt.format(at);
}

// 'YYYY-MM-DD' ± n일. 날짜 문자열을 UTC 자정으로 읽어 더하면 시간대와 무관하다.
export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

// 그 날짜가 든 주의 월요일(주 = 월 00:00 ~ 일 24:00 KST, API 1장).
export function weekStartOf(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0=일
  return addDays(date, dow === 0 ? -6 : 1 - dow);
}

// 그 날짜의 KST 00:00 시각
export function kstMidnight(date: string): Date {
  return new Date(`${date}T00:00:00+09:00`);
}

export function kstWeekStart(at: Date): string {
  return weekStartOf(kstDate(at));
}

// 경로 {week}: 'current' 또는 월요일 날짜. 범위는 지난 52주 ~ 다음 주(GET 이 행을 만들어서 아무 주나 못 만들게). 아니면 null → 400.
export function parseWeek(raw: string, now: Date): string | null {
  const cur = kstWeekStart(now);
  if (raw === 'current') return cur;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) return null;
  if (weekStartOf(raw) !== raw) return null;
  const diff = (Date.parse(`${raw}T00:00:00Z`) - Date.parse(`${cur}T00:00:00Z`)) / DAY_MS;
  return diff < -52 * 7 || diff > 7 ? null : raw;
}
