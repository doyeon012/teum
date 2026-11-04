/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { battleLine, pct } from './battle.ts';

describe('팀 대결 문구', () => {
  it('퍼센트는 내림, 없으면 —', () => {
    assert.equal(pct(0.799), '79%');
    assert.equal(pct(1), '100%');
    assert.equal(pct(null), '—');
  });

  it('이기면 승, 져도 같이 채운 만큼, 확정 전엔 집계 중', () => {
    const base = { opponentName: '토익 팀', myScore: 0.82, theirScore: 0.76 };
    assert.equal(
      battleLine({ ...base, result: 'win', finalized: true }, '이직 준비 팀'),
      '이직 준비 팀 승! 82% vs 76%',
    );
    assert.equal(
      battleLine({ ...base, myScore: 0.76, theirScore: 0.82, result: 'lose', finalized: true }, '이직 준비 팀'),
      '같이 76% 채웠어요 · 토익 팀 82%',
    );
    assert.equal(battleLine({ ...base, result: 'win', finalized: false }, '우리'), '우리 82% · 토익 팀 76% · 집계 중');
    assert.equal(
      battleLine({ ...base, myScore: null, theirScore: null, result: 'draw', finalized: true }, '우리'),
      '토익 팀와 비겼어요',
    );
  });
});
