// 팀 대결 표시용(#43). 점수 계산은 서버(battles/battle-score.ts)만 — 여기는 문구.
// 진 팀에도 '같이 ○% 채웠어요'(스토리보드 14), 빨강·'패배' 없음.
export type BattleResult = {
  opponentName: string;
  myScore: number | null;
  theirScore: number | null;
  result: 'win' | 'lose' | 'draw';
  finalized: boolean;
};

export const pct = (x: number | null) => (x === null ? '—' : `${Math.floor(x * 100 + 1e-9)}%`);

export function battleLine(r: BattleResult, myTeam: string): string {
  if (!r.finalized) return `${myTeam} ${pct(r.myScore)} · ${r.opponentName} ${pct(r.theirScore)} · 집계 중`;
  if (r.result === 'win') return `${myTeam} 승! ${pct(r.myScore)} vs ${pct(r.theirScore)}`;
  if (r.result === 'lose') return `같이 ${pct(r.myScore)} 채웠어요 · ${r.opponentName} ${pct(r.theirScore)}`;
  return r.myScore === null && r.theirScore === null
    ? `${r.opponentName}와 비겼어요`
    : `비겼어요 · ${pct(r.myScore)} vs ${pct(r.theirScore)}`;
}
