/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dayIndex, dayLabel, hoursShort, leftMinutes, mapHours, nextGapText } from './week-view.ts';

describe('이번 주 고른 날(#149)', () => {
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
    assert.equal(hoursShort(270), '4시간\n30분');
    assert.equal(hoursShort(15), '15분');
    assert.equal(hoursShort(120), '2시간');
    assert.equal(hoursShort(0), '–');
  });
});

describe('한 주 지도(#168)', () => {
  it('세로 축은 기본 7~22시, 조각이 넘치면 넓힌다', () => {
    assert.deepEqual(mapHours([]), { from: 7, to: 22 });
    assert.deepEqual(mapHours([{ startMin: 330, endMin: 400 }]), { from: 5, to: 22 });
    assert.deepEqual(mapHours([{ startMin: 1170, endMin: 1410 }]), { from: 7, to: 24 });
  });
});

describe('이번 주 세 칸(#165 시안 R3)', () => {
  const wk = (d: number) => [
    { weekday: d, startMin: 480, endMin: 540 },
    { weekday: d, startMin: 1080, endMin: 1140 },
    { weekday: d, startMin: 1170, endMin: 1320 },
  ];
  const pieces = [0, 1, 2, 3].flatMap(wk);
  it('남은 틈 = 오늘 지금 뒤 + 다음 날들', () => {
    assert.equal(leftMinutes(pieces, 2, 900), 60 + 150 + 270); // 수 15시 → 수 18–19 · 19:30–22 + 목
    assert.equal(leftMinutes(pieces, 2, 1110), 30 + 150 + 270); // 18:30 — 든 조각은 남은 만큼
    assert.equal(leftMinutes(pieces, null, 0), 270 * 4);
    assert.equal(leftMinutes(pieces, 6, 0), 0);
  });
  it('다음 틈: 지금 · 오늘 시각 · 다른 날 요일', () => {
    assert.equal(nextGapText(pieces, 2, 900), '18:00');
    assert.equal(nextGapText(pieces, 2, 1100), '지금');
    assert.equal(nextGapText(pieces, 2, 1320), '목 08:00');
    assert.equal(nextGapText(pieces, 3, 1400), '–');
    assert.equal(nextGapText(pieces, null, 0), '월 08:00');
  });
});
