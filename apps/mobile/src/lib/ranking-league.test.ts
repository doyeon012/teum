/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dday, nextTarget } from './ranking.ts';

const it2 = (nickname: string, rank: number, rate: number, isMe = false) => ({ nickname, rank, rate, isMe });

describe('리그(#153)', () => {
  it('바로 앞 사람까지 %p · 게이지', () => {
    const items = [it2('엄마', 1, 0.8), it2('민지', 2, 0.61), it2('나', 3, 0.43, true)];
    assert.deepEqual(nextTarget(items, { rank: 3, rate: 0.43 }), {
      nickname: '민지',
      rank: 2,
      gapPt: 18,
      ratio: 0.43 / 0.61,
    });
  });
  it('1위 · 순위 없음이면 null', () => {
    assert.equal(nextTarget([it2('나', 1, 0.5, true)], { rank: 1, rate: 0.5 }), null);
    assert.equal(nextTarget([], { rank: null, rate: null }), null);
  });
  it('D-day', () => {
    assert.equal(dday('2026-11-09', '2026-11-09'), 'D-6');
    assert.equal(dday('2026-11-09', '2026-11-15'), 'D-DAY');
  });
});
