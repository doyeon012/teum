/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dayIndex, dayLabel, defaultDay, hoursShort } from './week-view.ts';

describe('이번 주 고른 날(#149)', () => {
  it('처음엔 내일, 일요일이면 오늘', () => {
    assert.equal(defaultDay(0), 1);
    assert.equal(defaultDay(5), 6);
    assert.equal(defaultDay(6), 6);
    assert.equal(defaultDay(null), 0);
  });
  it('주 안 칸', () => {
    assert.equal(dayIndex('2026-11-09', '2026-11-10'), 1);
    assert.equal(dayIndex('2026-11-09', '2026-11-15'), 6);
  });
  it('이름: 오늘 · 내일 · 요일', () => {
    assert.equal(dayLabel(1, 1), '오늘');
    assert.equal(dayLabel(2, 1), '내일');
    assert.equal(dayLabel(4, 1), '금요일');
  });
  it('막대 위 숫자', () => {
    assert.equal(hoursShort(270), '4.5h');
    assert.equal(hoursShort(0), '–');
  });
});
