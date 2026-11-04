import { describe, expect, it } from 'vitest';
import { memberRate, outcome, seasonTable, teamScore, type MemberScore } from './battle-score.js';

const m = (rate: number | null, state: MemberScore['state'] = 'ok'): MemberScore => ({
  userId: String(Math.random()),
  nickname: 'x',
  state,
  rate,
});

describe('팀 대결 점수', () => {
  it('팀원 달성률 = 내 챌린지들 평균(각 100%에서 멈춤), 목표 없는 챌린지는 빠짐', () => {
    expect(memberRate([0.5, 1.4])).toBe(0.75);
    expect(memberRate([null, 0.6])).toBe(0.6);
    expect(memberRate([null])).toBeNull();
  });

  it('인원이 다른 두 팀 — 팀 점수는 평균 달성률이라 인원 수와 상관없음, 쉬는 사람·목표 전은 빠짐', () => {
    const big = [m(0.78), m(0.6), m(1), m(null, 'rest')]; // 도연·민수·지은 + 하은 쉼 → (0.78+0.6+1)/3
    const small = [m(0.76), m(null, 'noTarget')];
    expect(teamScore(big)).toBeCloseTo(0.7933, 4);
    expect(teamScore(small)).toBe(0.76);
    expect(outcome(teamScore(big), teamScore(small))).toBe('win');
    expect(outcome(teamScore(small), teamScore(big))).toBe('lose');
  });

  it('아무도 점수가 없으면 null, 점수 없는 팀이 있거나 같으면 비김', () => {
    expect(teamScore([m(null, 'rest')])).toBeNull();
    expect(outcome(null, 0.5)).toBe('draw');
    expect(outcome(0.50001, 0.5)).toBe('draw');
  });

  it('월 시즌 순위 — 승 많은 순, 같으면 패 적은 순·평균 점수, 다 같으면 같은 순위', () => {
    // 4주: A vs B 3번(A 2승 1패), A vs C 1번(A 승). B vs C 없음
    const games = [
      { a: 'A', b: 'B', scoreA: 0.82, scoreB: 0.76 },
      { a: 'B', b: 'A', scoreA: 0.9, scoreB: 0.7 },
      { a: 'A', b: 'B', scoreA: 0.8, scoreB: 0.6 },
      { a: 'C', b: 'A', scoreA: 0.5, scoreB: 0.55 },
    ];
    const t = seasonTable(games, ['A', 'B', 'C']);
    expect(t.map((r) => [r.groupId, r.wins, r.losses, r.rank])).toEqual([
      ['A', 3, 1, 1],
      ['B', 1, 2, 2],
      ['C', 0, 1, 3],
    ]);
    const tie = seasonTable([{ a: 'X', b: 'Y', scoreA: 0.5, scoreB: 0.5 }], ['X', 'Y']);
    expect(tie.map((r) => [r.draws, r.rank])).toEqual([
      [1, 1],
      [1, 1],
    ]);
  });
});
