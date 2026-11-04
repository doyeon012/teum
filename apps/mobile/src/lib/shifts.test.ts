/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { codeSummary, DEFAULT_CODES, nextCode } from './shifts.ts';

describe('교대 근무 코드 표시', () => {
  it('요약 한 줄 — 낮 근무 · 밤 근무(다음 날 끝 + 근무 뒤 잠) · 쉬는 날', () => {
    const [d, , n, off] = DEFAULT_CODES;
    assert.equal(codeSummary(d), '07:00–15:30');
    assert.equal(codeSummary(n), '23:00–다음 날 07:30 · 잠 다음 날 08:00–15:00');
    assert.equal(codeSummary(off), '쉬는 날');
  });

  it('근무표 칸은 누를 때마다 다음 코드, 끝에서 비움, 비움에서 처음', () => {
    const ids = ['d', 'e', 'n', 'off'];
    assert.equal(nextCode(ids, null), 'd');
    assert.equal(nextCode(ids, 'd'), 'e');
    assert.equal(nextCode(ids, 'off'), null);
    assert.equal(nextCode(ids, 'gone'), null); // 보관된 코드면 비움으로
    assert.equal(nextCode([], null), null);
  });
});
