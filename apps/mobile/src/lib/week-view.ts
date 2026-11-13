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
// 소수는 안 쓴다(#165).
// 요일 밑 짧은 글자 — 한글 단위로: 15분 · 4시간 · 4시간\n30분
export function hoursShort(min: number): string {
  if (min <= 0) return '–';
  // 다른 곳과 같은 '1시간 50분' 표기(11-13 #165 — 전엔 '1.8시간'). 요일 칸이 좁아 시간 · 분은 두 줄
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}분`;
  return r === 0 ? `${h}시간` : `${h}시간\n${r}분`;
}

// 한 주 지도(#168) — 세로 축 범위. 틈 조각이 든 시간만 보이게: 기본 7~24시, 조각이 더 이르면 그 정시부터.
export function mapHours(pieces: { startMin: number; endMin: number }[]): { from: number; to: number } {
  const first = pieces.reduce((m, p) => Math.min(m, p.startMin), 7 * 60);
  const last = pieces.reduce((m, p) => Math.max(m, p.endMin), 22 * 60);
  return { from: Math.floor(first / 60), to: Math.min(24, Math.ceil(last / 60)) };
}

type Piece = { weekday: number; startMin: number; endMin: number };

// 남은 틈(#165 시안 R3 세 칸) — 지금 뒤에 남은 조각 길이 합. 오늘 조각은 지금부터, 주가 아직 안 왔으면 전부.
export function leftMinutes(pieces: Piece[], todayIdx: number | null, nowMin: number): number {
  if (todayIdx === null || todayIdx < 0) return pieces.reduce((a, p) => a + p.endMin - p.startMin, 0);
  return pieces.reduce((a, p) => {
    if (p.weekday > todayIdx) return a + p.endMin - p.startMin;
    if (p.weekday === todayIdx) return a + Math.max(0, p.endMin - Math.max(p.startMin, nowMin));
    return a;
  }, 0);
}

// 다음 틈 — 지금 든 조각이면 '지금', 오늘 뒤면 '18:00', 다른 날이면 '목 08:00', 이번 주에 더 없으면 '–'
export function nextGapText(pieces: Piece[], todayIdx: number | null, nowMin: number): string {
  const t = todayIdx === null || todayIdx < 0 ? -1 : todayIdx;
  const next = [...pieces]
    .sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin)
    .find((p) => p.weekday > t || (p.weekday === t && p.endMin > nowMin));
  if (!next) return '–';
  const hm = `${String(Math.floor(next.startMin / 60)).padStart(2, '0')}:${String(next.startMin % 60).padStart(2, '0')}`;
  if (next.weekday !== t) return `${NAMES[next.weekday]} ${hm}`;
  return next.startMin <= nowMin ? '지금' : hm;
}
