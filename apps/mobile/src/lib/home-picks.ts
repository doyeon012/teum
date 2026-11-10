// 홈 '지금 하기 좋은 것'(#147, 시안 v2) — 다 채운 건 빼고, 지금 틈 조각 묶음(whenHint)이 맞는 것 먼저 → 많이 남은 순, 4개.
// 서버 순서(남은 비율 큰 순)를 그대로 받아 '지금' 맞는 것만 앞으로 올린다(정렬은 안정).
type Pickable = { target: number | null; progress: number; whenHint?: string | null };

export const HOME_PICKS = 4;

export function isFull(c: Pickable): boolean {
  return c.target !== null && c.target > 0 && c.progress >= c.target;
}

export function homePicks<T extends Pickable>(list: T[], nowBundle: string | null, n = HOME_PICKS): T[] {
  const open = list.filter((c) => !isFull(c));
  const hit = (c: T) => (nowBundle !== null && c.whenHint === nowBundle ? 0 : 1);
  return open
    .map((c, i) => ({ c, i }))
    .sort((a, b) => hit(a.c) - hit(b.c) || a.i - b.i)
    .slice(0, n)
    .map((x) => x.c);
}

// 조각 막대 아래 시각 — 정각이면 시만("07–08"), 아니면 "19:30–22"
export function spanShort(startMin: number, endMin: number): string {
  const f = (m: number) => {
    const h = String(Math.floor(m / 60)).padStart(2, '0');
    return m % 60 === 0 ? h : `${h}:${String(m % 60).padStart(2, '0')}`;
  };
  return `${f(startMin)}–${f(endMin)}`;
}
