/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  goalProgressText,
  goalTargetText,
  isLastWeekOfMonth,
  monthLabel,
  monthOfWeek,
  shiftMonth,
  stackedText,
} from './month.ts';

describe('월간 목표 표시', () => {
  it('이번 달 = 목요일이 든 달', () => {
    assert.equal(monthOfWeek('2026-10-26'), '2026-10'); // 목 10-29
    assert.equal(monthOfWeek('2026-11-30'), '2026-12'); // 목 12-03
    assert.equal(monthOfWeek('2026-09-28'), '2026-10'); // 목 10-01
  });

  it('달 더하기·이름', () => {
    assert.equal(shiftMonth('2026-12', 1), '2027-01');
    assert.equal(shiftMonth('2026-01', -1), '2025-12');
    assert.equal(monthLabel('2026-03'), '3월');
  });

  it('그 달 마지막 주', () => {
    assert.equal(isLastWeekOfMonth('2026-11-23'), true); // 다음 주(11-30) 목요일은 12월
    assert.equal(isLastWeekOfMonth('2026-11-16'), false);
    assert.equal(isLastWeekOfMonth('2026-10-26'), true); // 다음 주(11-02) 는 11월
  });

  it('숫자·쌓인 것 한 줄', () => {
    assert.equal(goalTargetText(600, 'minutes'), '10시간');
    assert.equal(goalTargetText(8, 'count'), '8회');
    assert.equal(goalTargetText(null, null), null);
    assert.equal(stackedText(660, 6), '11시간 · 6회');
    assert.equal(stackedText(0, 0), '기록 없음');
  });

  it('월 회고 목표 한 줄 — 목표 단위로, 0 이어도 숫자', () => {
    assert.equal(goalProgressText(30, 0, 600, 'minutes'), '30분 / 10시간');
    assert.equal(goalProgressText(0, 0, 8, 'count'), '0회 / 8회');
    assert.equal(goalProgressText(90, 2, 8, 'count'), '2회 / 8회 · 1시간 30분');
    assert.equal(goalProgressText(0, 0, null, null), '기록 없음');
  });
});
