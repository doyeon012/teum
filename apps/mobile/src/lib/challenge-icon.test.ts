/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { iconFor } from './challenge-icon.ts';

describe('iconFor — 챌린지 아이콘(#151)', () => {
  it('이름 낱말', () => {
    assert.equal(iconFor('운동'), 'run');
    assert.equal(iconFor('독서'), 'read');
    assert.equal(iconFor('영어'), 'globe');
    assert.equal(iconFor('코딩'), 'code');
    assert.equal(iconFor('명상'), 'leaf');
  });
  it('이름에 없으면 카테고리', () => assert.equal(iconFor('아침 루틴', '운동'), 'run'));
  it('둘 다 없으면 별', () => assert.equal(iconFor('아현이 괴롭히기', null), 'star'));
});
