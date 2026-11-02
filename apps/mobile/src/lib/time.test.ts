/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { clockKo, spanKo } from './time.ts';

describe('기록 시각 한 줄', () => {
  it('같은 날이면 시각만, 자정을 넘으면 요일을 붙인다(#26)', () => {
    const [a, b] = ['2026-11-02T14:00:00Z', '2026-11-02T14:30:00Z']; // 월 23:00–23:30 KST
    assert.equal(spanKo(a, b), `${clockKo(a)}–${clockKo(b)}`);
    const cross = spanKo('2026-11-01T14:30:00Z', '2026-11-01T15:30:00Z'); // 일 23:30 – 월 00:30 KST
    assert.match(cross, /^일 .+–월 .+$/);
  });
});
