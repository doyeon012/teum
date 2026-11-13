// 순위(30번, #124) 표시용 순수 함수 — 계산은 서버(rankings/rank.ts), 여기는 글자만.
export function ratePct(rate: number | null): string {
  return rate === null ? '—' : `${Math.floor(rate * 100 + 1e-9)}%`;
}

// '같이' 탭 위 한 줄(12번 '내 순위 요약') — 쉬면 '쉬어가는 중', 나뿐이면 null(줄 안 보임)
export function rankSummary(r: {
  me: { rank: number | null; rate: number | null; resting: boolean };
  total: number;
}): string | null {
  if (r.me.resting) return '이번 주는 쉬어가는 중';
  if (r.total < 2 || r.me.rank === null) return null;
  return `친구 중 ${r.me.rank}위 · ${ratePct(r.me.rate)}`;
}

// 리그 '다음 목표'(#153) — 바로 앞 순위 사람과 %p 차이 · 게이지(내 % ÷ 그 사람 %). 1위거나 순위 없으면 null
export function nextTarget(
  items: { nickname: string; rank: number; rate: number; isMe: boolean }[],
  me: { rank: number | null; rate: number | null },
): { nickname: string; rank: number; gapPt: number; ratio: number } | null {
  if (me.rank === null || me.rate === null || me.rank <= 1) return null;
  const ahead = items.filter((x) => !x.isMe && x.rank < (me.rank as number));
  if (!ahead.length) return null;
  const t = ahead.reduce((a, b) => (b.rank > a.rank ? b : a));
  const p = (r: number) => Math.floor(r * 100 + 1e-9);
  return {
    nickname: t.nickname,
    rank: t.rank,
    gapPt: p(t.rate) - p(me.rate),
    ratio: t.rate > 0 ? Math.min(1, me.rate / t.rate) : 1,
  };
}

// 마감까지 남은 날(일요일 밤) — 'D-6' · 일요일 'D-DAY'
export function dday(weekStart: string, today: string): string {
  const n = 6 - Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${weekStart}T00:00:00Z`)) / 86_400_000);
  return n <= 0 ? 'D-DAY' : `D-${n}`;
}

// 모두 1% 미만이면 순위를 매기지 않는다(#165 한 바퀴 — 다 같이 1위 + '1위예요 · 지키면 돼요'가 어색했음).
// 서버(rank.ts)가 내림한 % 로 순위를 매겨 1% 미만은 다 같은 0% 로 묶인다 — 운영 11-11: 0.55% · 0.67% 가 둘 다 1위.
// 'none' = 아무도 안 채움, 'under1' = 채웠지만 다들 1% 미만, null = 순위 보여 줌
export function nobodyFilled(items: { rate: number | null }[]): 'none' | 'under1' | null {
  if (!items.length || !items.every((x) => Math.floor((x.rate ?? 0) * 100 + 1e-9) === 0)) return null;
  return items.every((x) => !x.rate) ? 'none' : 'under1';
}

// 앞 사람까지 %p → 대략 시간(내 틈 기준, 10분 단위 올림). 틈 0 · 차이 0 이면 null(11-13 그룹 리그 '약 1시간 50분')
export function gapPtMinutes(gapPt: number, gapMinutes: number): number | null {
  if (gapPt <= 0 || gapMinutes <= 0) return null;
  return Math.max(10, Math.ceil(((gapPt / 100) * gapMinutes) / 10) * 10);
}

// 지난주 나(11-13) — 이번 주 채운 분 − 지난주 같은 시각까지 채운 분. 지난주 값이 없으면 null
export function vsLastWeek(
  filledMinutes: number,
  last: { filledMinutes: number; rate: number } | null | undefined,
): { diffMinutes: number; lastRate: number } | null {
  if (!last) return null;
  return { diffMinutes: filledMinutes - last.filledMinutes, lastRate: last.rate };
}
