/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dayIndex, dayLabel, daysLeft, defaultDay, hoursShort, mapHours } from './week-view.ts';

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
    assert.equal(hoursShort(270), '4h30m');
    assert.equal(hoursShort(15), '15m');
    assert.equal(hoursShort(120), '2h');
    assert.equal(hoursShort(0), '–');
  });
});

describe('한 주 지도(#168)', () => {
  it('세로 축은 기본 7~22시, 조각이 넘치면 넓힌다', () => {
    assert.deepEqual(mapHours([]), { from: 7, to: 22 });
    assert.deepEqual(mapHours([{ startMin: 330, endMin: 400 }]), { from: 5, to: 22 });
    assert.deepEqual(mapHours([{ startMin: 1170, endMin: 1410 }]), { from: 7, to: 24 });
  });
  it('남은 날은 오늘 포함', () => {
    assert.equal(daysLeft(1), 6);
    assert.equal(daysLeft(6), 1);
    assert.equal(daysLeft(null), 7);
  });
});
