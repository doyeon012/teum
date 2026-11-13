/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { gapPtMinutes, nobodyFilled, rankSummary, ratePct, vsLastWeek } from './ranking.ts';

describe('순위 표시', () => {
  it('채움률 % 내림, 없으면 —', () => {
    assert.equal(ratePct(0.729), '72%');
    assert.equal(ratePct(1), '100%');
    assert.equal(ratePct(null), '—');
  });
  it('요약 한 줄 — 나뿐이면 안 보임, 쉬면 쉬어가는 중', () => {
    assert.equal(rankSummary({ me: { rank: 3, rate: 0.72, resting: false }, total: 4 }), '친구 중 3위 · 72%');
    assert.equal(rankSummary({ me: { rank: 1, rate: 0.5, resting: false }, total: 1 }), null);
    assert.equal(rankSummary({ me: { rank: null, rate: null, resting: true }, total: 3 }), '이번 주는 쉬어가는 중');
  });
});

describe('아무도 안 채움(#165)', () => {
  it('모두 0 이면 none, 다들 1% 미만이면 under1(운영 11-11 0.55% · 0.67%), 한 명이라도 1% 이상이면 null', () => {
    assert.equal(nobodyFilled([{ rate: 0 }, { rate: 0 }]), 'none');
    assert.equal(nobodyFilled([{ rate: 0 }, { rate: null }]), 'none');
    assert.equal(nobodyFilled([{ rate: 0.0055 }, { rate: 0.0067 }]), 'under1');
    assert.equal(nobodyFilled([{ rate: 0 }, { rate: 0.01 }]), null);
    assert.equal(nobodyFilled([]), null);
  });
});

describe('앞 사람까지 시간 · 지난주 나(11-13)', () => {
  it('%p × 내 틈, 10분 단위 올림 · 최소 10분', () => {
    assert.equal(gapPtMinutes(5, 2250), 120); // 112.5 → 120
    assert.equal(gapPtMinutes(1, 300), 10); // 3 → 10
    assert.equal(gapPtMinutes(0, 2250), null);
    assert.equal(gapPtMinutes(5, 0), null);
  });
  it('이번 주 − 지난주 같은 시각, 지난주 없으면 null', () => {
    assert.deepEqual(vsLastWeek(250, { filledMinutes: 170, rate: 0.22 }), { diffMinutes: 80, lastRate: 0.22 });
    assert.deepEqual(vsLastWeek(30, { filledMinutes: 60, rate: 0.1 }), { diffMinutes: -30, lastRate: 0.1 });
    assert.equal(vsLastWeek(30, null), null);
  });
});
