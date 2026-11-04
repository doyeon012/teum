// 팀 대결 점수(#43) — 순수 함수. 시간 많은 팀이 아니라 자기 목표를 잘 채운 팀이 이긴다(기획노트).
// 팀원 달성률 = 그 주 대결 챌린지(평균 모드는 그 그룹의 주 챌린지 전부, 챌린지 모드는 지정 하나)에서 내 목표 대비 달성률의 평균(각 100%에서 멈춤).
// 팀 점수 = 팀원 달성률의 평균. 쉬어가는 사람·목표가 없는 사람(목표 0·참여 안 함)은 빠진다. 아무도 없으면 null(점수 없음).
export type MemberScore = { userId: string; nickname: string; state: 'ok' | 'rest' | 'noTarget'; rate: number | null };

export function memberRate(rates: (number | null)[]): number | null {
  const ok = rates.filter((r): r is number => r !== null);
  return ok.length ? ok.reduce((a, b) => a + Math.min(1, b), 0) / ok.length : null;
}

export function teamScore(members: MemberScore[]): number | null {
  const ok = members.filter((m) => m.state === 'ok' && m.rate !== null).map((m) => m.rate as number);
  return ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null;
}

// 결과 — 점수가 없는 팀은 진 것으로 치지 않고 비김(둘 다 없으면 비김). 소수 넷째 자리까지 같으면 비김(저장 정밀도 numeric(5,4))
export function outcome(mine: number | null, theirs: number | null): 'win' | 'lose' | 'draw' {
  const a = mine === null ? null : Math.round(mine * 10000);
  const b = theirs === null ? null : Math.round(theirs * 10000);
  if (a === null || b === null || a === b) return 'draw';
  return a > b ? 'win' : 'lose';
}

// 월 시즌 팀 순위(#44) — 이번 달(목요일 기준) 확정된 대결 결과로 팀마다 승·패·비김. 순위: 승 많은 순 → 패 적은 순 → 평균 점수 높은 순.
// 셋이 다 같으면 같은 순위. 팀 단위만 — 개인 순위 없음.
export type SeasonGame = { a: string; b: string; scoreA: number | null; scoreB: number | null };
export type SeasonRow = {
  groupId: string;
  wins: number;
  losses: number;
  draws: number;
  avg: number | null;
  rank: number;
};

export function seasonTable(games: SeasonGame[], teams: string[]): SeasonRow[] {
  const rows = new Map<string, { wins: number; losses: number; draws: number; scores: number[] }>(
    teams.map((t) => [t, { wins: 0, losses: 0, draws: 0, scores: [] }]),
  );
  for (const g of games) {
    for (const [me, my, their] of [
      [g.a, g.scoreA, g.scoreB],
      [g.b, g.scoreB, g.scoreA],
    ] as [string, number | null, number | null][]) {
      const r = rows.get(me);
      if (!r) continue;
      const o = outcome(my, their);
      if (o === 'win') r.wins++;
      else if (o === 'lose') r.losses++;
      else r.draws++;
      if (my !== null) r.scores.push(my);
    }
  }
  const list = [...rows.entries()].map(([groupId, r]) => ({
    groupId,
    wins: r.wins,
    losses: r.losses,
    draws: r.draws,
    avg: r.scores.length ? r.scores.reduce((a, b) => a + b, 0) / r.scores.length : null,
    rank: 0,
  }));
  const key = (r: (typeof list)[number]) => [-r.wins, r.losses, -(r.avg ?? -1)] as const;
  list.sort((x, y) => {
    const a = key(x);
    const b = key(y);
    return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  });
  list.forEach((r, i) => {
    const prev = list[i - 1];
    r.rank = prev && key(prev).every((v, k) => Math.abs(v - key(r)[k]) < 1e-9) ? prev.rank : i + 1;
  });
  return list;
}
