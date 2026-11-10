/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { homePicks, spanShort } from './home-picks.ts';

const ch = (id: string, progress: number, target: number | null, whenHint: string | null = null) => ({
  id,
  progress,
  target,
  whenHint,
});

describe('homePicks — 홈 지금 하기 좋은 것(#147)', () => {
  it('다 채운 건 빼고 4개까지', () => {
    const list = [ch('a', 0, 60), ch('b', 60, 60), ch('c', 0, 60), ch('d', 0, 60), ch('e', 0, 60), ch('f', 0, 60)];
    assert.deepEqual(
      homePicks(list, null).map((x) => x.id),
      ['a', 'c', 'd', 'e'],
    );
  });
  it('지금 묶음이 맞는 것을 앞으로, 나머지는 받은 순서', () => {
    const list = [ch('a', 0, 60), ch('b', 30, 60, 'evening'), ch('c', 0, 60, 'commute')];
    assert.deepEqual(
      homePicks(list, 'evening').map((x) => x.id),
      ['b', 'a', 'c'],
    );
  });
  it('목표 없는 것은 다 채운 걸로 안 봄', () => {
    assert.equal(homePicks([ch('a', 5, null)], null).length, 1);
  });
  it('다 채우면 빈 목록', () => {
    assert.equal(homePicks([ch('a', 60, 60)], null).length, 0);
  });
});

describe('spanShort', () => {
  it('정각은 시만', () => assert.equal(spanShort(420, 480), '07–08'));
  it('분이 있으면 분까지', () => assert.equal(spanShort(1170, 1320), '19:30–22'));
});
