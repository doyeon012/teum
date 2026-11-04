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
