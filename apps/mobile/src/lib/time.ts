// 표시용만 (코드설계 2-3). 주 경계·틈 판단은 서버.
// 시간 표기 규칙(UI방향 10-21): 1시간 미만 "40분", 이상 "7시간 40분", 좁은 칸만 "7h 40m".
// (#155) 설정 › 화면 › 세부 '시간 표시' — ThemeProvider 가 setTimeFormat 으로 맞춘다. 화면은 usePalette 로 다시 그려진다
let fmt: 'ko' | 'h' | 'clock' = 'ko';
export function setTimeFormat(f: 'ko' | 'h' | 'clock'): void {
  fmt = f;
}
export function minutesKo(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (fmt === 'h') return `${Math.round((m / 60) * 10) / 10}h`;
  if (fmt === 'clock') return `${h}:${String(r).padStart(2, '0')}`;
  if (h === 0) return `${r}분`;
  return r === 0 ? `${h}시간` : `${h}시간 ${r}분`;
}

export function minutesShort(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  return r === 0 ? `${h}h` : `${h}h ${r}m`;
}

export function clockKo(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' }).format(d);
}

const KST_MS = 9 * 3_600_000;
const DAY_KO = ['일', '월', '화', '수', '목', '금', '토'];

// 기록 한 줄의 시각: 같은 날이면 "오후 11:00–오후 11:30", 자정을 넘으면 요일을 붙여 "일 오후 11:30–월 오전 12:30"(#26)
export function spanKo(startIso: string, endIso: string): string {
  const s = new Date(Date.parse(startIso) + KST_MS);
  const e = new Date(Date.parse(endIso) + KST_MS);
  if (s.toISOString().slice(0, 10) === e.toISOString().slice(0, 10)) return `${clockKo(startIso)}–${clockKo(endIso)}`;
  return `${DAY_KO[s.getUTCDay()]} ${clockKo(startIso)}–${DAY_KO[e.getUTCDay()]} ${clockKo(endIso)}`;
}
