// 표시용만 (코드설계 2-3). 주 경계·틈 판단은 서버.
// 시간 표기 규칙(UI방향 10-21): 1시간 미만 "40분", 이상 "7시간 40분", 좁은 칸만 "7h 40m".
export function minutesKo(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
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
