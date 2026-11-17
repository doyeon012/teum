// 개인 순위(#124, 화면 30) 순수 함수. 채움률 = 채운 시간 ÷ 틈(100%에서 멈춤). 같은 %(내림)면 같은 순위.
// 쉬는 사람·틈 0 은 순위에서 빠짐. 숨긴 사람(hide_from_ranking)은 목록·인원 수에서 빠지지만 내 자리는 나에게 보임.
export type Entry = {
  userId: string;
  nickname: string;
  filled: number;
  gap: number;
  resting: boolean;
  hidden: boolean;
  isMe: boolean;
};
export type Ranked = { userId: string; nickname: string; rank: number; rate: number; isMe: boolean };

export function rateOf(filled: number, gap: number): number | null {
  return gap > 0 ? Math.min(1, filled / gap) : null;
}

const pct = (rate: number) => Math.floor(rate * 100 + 1e-9);

export function rankEntries(entries: Entry[]): { items: Ranked[]; me: { rank: number | null; rate: number | null } } {
  const eligible = entries.filter((e) => !e.resting && e.gap > 0);
  const scored = eligible.map((e) => ({ e, rate: rateOf(e.filled, e.gap) as number }));
  const visible = scored.filter((s) => !s.e.hidden || s.e.isMe);
  const rankOf = (rate: number) => 1 + visible.filter((s) => !s.e.hidden && pct(s.rate) > pct(rate)).length;
  const items = visible
    .filter((s) => !s.e.hidden)
    .map((s) => ({ userId: s.e.userId, nickname: s.e.nickname, rank: rankOf(s.rate), rate: s.rate, isMe: s.e.isMe }))
    .sort((a, b) => a.rank - b.rank || a.nickname.localeCompare(b.nickname, 'ko'));
  const mine = scored.find((s) => s.e.isMe);
  return { items, me: mine ? { rank: rankOf(mine.rate), rate: mine.rate } : { rank: null, rate: null } };
}

// 순위에 없는 사람(11-17 #165) — 주 행 없음 · 쉼 · 틈 0. 나 · 숨긴 사람 빼고 이름순(3명 그룹이 '혼자'로 보이지 않게)
export function unrankedOf(entries: Entry[]): { userId: string; nickname: string }[] {
  return entries
    .filter((e) => !e.isMe && !e.hidden && (e.resting || e.gap <= 0))
    .map((e) => ({ userId: e.userId, nickname: e.nickname }))
    .sort((a, b) => a.nickname.localeCompare(b.nickname, 'ko'));
}

// 지난주 대비 순위 변화(#153) — 양수 = 올라감. 지난주에 순위가 없었으면(새로 옴 · 쉬었음 · 틈 0) null.
export function rankChange(rank: number | null, prevRank: number | undefined | null): number | null {
  if (rank === null || prevRank === null || prevRank === undefined) return null;
  return prevRank - rank;
}

// 내 자리까지 포함한 사람별 순위(숨긴 사람 빼고 + 나)
export function rankMap(r: ReturnType<typeof rankEntries>, meId: string): Map<string, number> {
  const m = new Map(r.items.map((x) => [x.userId, x.rank]));
  if (r.me.rank !== null) m.set(meId, r.me.rank);
  return m;
}
