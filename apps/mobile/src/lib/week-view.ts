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

// 시간표 탭(11-18 시안 — 에브리타임식 주 그리드)의 회색 일정 칸. 내 일정(고정 · 출퇴근) + 이번 주만 다른 일정.
// 잠 · 식사 · 준비는 안 그린다(빈 회색이면 충분). 쉬기 · 쉬는 날은 옅은 칸 + 이름(rest) — 빈 자리면 왜 틈이 아닌지 안 보인다(12-08 #209).
// 자정을 넘는 일정은 다음 날 아침 조각으로 나눈다(일요일 밤은 버림).
export type TableBlock = { weekday: number; startMin: number; endMin: number; label: string; rest?: true };
type SrcBlock = { weekday: number; startMin: number; endMin: number; kind: string; label: string };
export function tableBlocks(
  blocks: SrcBlock[],
  exceptions: { date: string; startMin: number; endMin: number; label: string }[],
  weekStart: string,
): TableBlock[] {
  const out: TableBlock[] = [];
  for (const b of blocks) {
    if (b.kind === 'commute' || b.kind === 'rest' || (b.kind === 'fixed' && b.label !== '준비')) {
      const rest = b.kind === 'rest' ? ({ rest: true } as const) : {};
      out.push({ weekday: b.weekday, startMin: b.startMin, endMin: Math.min(b.endMin, 1440), label: b.label, ...rest });
      if (b.endMin > 1440 && b.weekday < 6)
        out.push({ weekday: b.weekday + 1, startMin: 0, endMin: b.endMin - 1440, label: b.label, ...rest });
    }
  }
  for (const e of exceptions) {
    const d = dayIndex(weekStart, e.date);
    if (d >= 0 && d <= 6) out.push({ weekday: d, startMin: e.startMin, endMin: e.endMin, label: e.label });
  }
  // 쉬기 칸이 먼저(아래에 깔린다) — 쉬는 날 낮에 일정이 겹치면 일정이 위
  return out.sort((a, b) => a.weekday - b.weekday || Number(!!b.rest) - Number(!!a.rest) || a.startMin - b.startMin);
}

// 그리드 세로 범위(정시) — 끝은 늘 24시(11-18 도연 '22시 이후엔 스크롤해야 해?'), 시작은 8시 · 더 이른 틈 · 일정이 있으면 그 정시.
export function tableHours(items: { startMin: number; endMin: number }[]): { from: number; to: number } {
  const first = items.reduce((m, p) => (p.endMin > 0 ? Math.min(m, p.startMin) : m), 8 * 60);
  return { from: Math.max(0, Math.floor(first / 60)), to: 24 };
}

// 오늘 다음 틈(시간표 탭 아래 칸) — 지금 든 조각이면 now, 오늘 뒤 조각, 오늘 더 없으면 이번 주 다음 날 조각. 없으면 null
export function nextGap<T extends Piece>(
  pieces: T[],
  todayIdx: number | null,
  nowMin: number,
): { piece: T; now: boolean; today: boolean } | null {
  const t = todayIdx === null || todayIdx < 0 ? -1 : todayIdx;
  const piece = [...pieces]
    .sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin)
    .find((p) => p.weekday > t || (p.weekday === t && p.endMin > nowMin));
  if (!piece) return null;
  return { piece, today: piece.weekday === t, now: piece.weekday === t && piece.startMin <= nowMin };
}
