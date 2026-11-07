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
