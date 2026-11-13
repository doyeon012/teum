import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { typeBlocks, typeLabel } from './user-types.ts';

describe('typeBlocks — 처음 시간표에 깔 유형 일정(11-13)', () => {
  it('직장인 = 평일 근무 09–18', () => {
    const b = typeBlocks(['worker']);
    assert.equal(b.length, 5);
    assert.deepEqual(b[0], { weekday: 0, startMin: 540, endMin: 1080, kind: 'fixed', label: '근무' });
  });
  it('겹치면 앞 유형만(직장인 + 프리랜서)', () => {
    assert.ok(typeBlocks(['worker', 'freelancer']).every((x) => x.label === '근무'));
  });
  it('일정 없는 유형은 빈 칸', () => {
    assert.deepEqual(typeBlocks(['student', 'shift']), []);
  });
  it('예전 값 이름', () => {
    assert.equal(typeLabel('parent'), '육아');
    assert.equal(typeLabel('custom', '혼자'), '혼자');
  });
});
