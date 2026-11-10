// 챌린지 탭 목록(#151, 시안 v2) — 카드(/challenges) + 진행(/today) 합치기 · 진행 중/완료 · 검색 · 정렬 · 카테고리 묶음.
// 계산(진행 · 목표)은 서버 값 그대로, 여기선 고르고 늘어놓기만.
export type Prog = { id: string; progress: number; target: number | null };
type Card = {
  id: string;
  name: string;
  measure: string;
  isHabit: boolean;
  categoryName?: string | null;
  groupName?: string | null;
  myPeriod?: { target: number } | null;
};

export type Item<C extends Card> = {
  card: C;
  progress: number;
  target: number | null;
  count: boolean; // 횟수(회) — 아니면 분
  full: boolean;
  left: number; // 남은 양(목표 없으면 0)
};

export const MANY = 6; // 이보다 많으면 검색 · 정렬 · 묶음

export function mergeItems<C extends Card>(cards: C[], prog: Prog[]): Item<C>[] {
  const by = new Map(prog.map((p) => [p.id, p]));
  return cards.map((card) => {
    const p = by.get(card.id);
    const target = p ? p.target : (card.myPeriod?.target ?? null);
    const progress = p?.progress ?? 0;
    const full = target !== null && target > 0 && progress >= target;
    return {
      card,
      progress,
      target,
      count: card.measure !== 'time' || card.isHabit,
      full,
      left: target ? Math.max(0, target - progress) : 0,
    };
  });
}

export type Sort = 'left' | 'name';

export function arrange<C extends Card>(items: Item<C>[], tab: 'ing' | 'full', q: string, sort: Sort): Item<C>[] {
  const list = items
    .filter((x) => (tab === 'full' ? x.full : !x.full))
    .filter((x) => !q || x.card.name.includes(q.trim()));
  // 많이 남은 순 = 남은 비율(목표 없는 건 뒤) — 단위(분 · 회)가 섞여서 비율로
  const ratio = (x: Item<C>) => (x.target ? x.left / x.target : -1);
  return [...list].sort(
    sort === 'name' ? (a, b) => a.card.name.localeCompare(b.card.name, 'ko') : (a, b) => ratio(b) - ratio(a),
  );
}

// 묶음 이름: 카테고리 → 없으면 그룹 챌린지는 '그룹'(남이 만들어 내 카테고리가 없는 것, #165) → 나머지 '기타'.
export const categoryLabel = (c: Card) => c.categoryName ?? (c.groupName ? '그룹' : '기타');

export function groupByCategory<C extends Card>(items: Item<C>[]): { name: string; items: Item<C>[] }[] {
  const out: { name: string; items: Item<C>[] }[] = [];
  for (const x of items) {
    const name = categoryLabel(x.card);
    const g = out.find((o) => o.name === name);
    if (g) g.items.push(x);
    else out.push({ name, items: [x] });
  }
  return out;
}
