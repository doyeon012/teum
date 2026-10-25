/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { daysInMonthOf, gapUse, percentOfGap, periodGapEstimate, recommendRange, timeStep } from './challenge-draft.ts';

describe('recommendRange', () => {
  it('틈 26시간 → 2시간 30분 ~ 4시간 (10%~15%, 30분 반올림)', () => {
    assert.deepEqual(recommendRange(26 * 60), [150, 240]);
  });
  it('틈이 작아도 최소 30분', () => {
    assert.deepEqual(recommendRange(60), [30, 30]);
  });
});

describe('periodGapEstimate', () => {
  it('주는 그대로, 달은 날수/7 배', () => {
    assert.equal(periodGapEstimate('week', 700, '2026-10-25'), 700);
    assert.equal(daysInMonthOf('2026-10-25'), 31);
    assert.equal(daysInMonthOf('2026-02-10'), 28);
    assert.equal(periodGapEstimate('month', 700, '2026-10-25'), 3100);
  });
});

describe('gapUse · percentOfGap', () => {
  it('시간은 그대로, 횟수+최소는 곱, 횟수·습관은 0', () => {
    assert.equal(gapUse('time', false, 180, null), 180);
    assert.equal(gapUse('count_min', false, 3, 30), 90);
    assert.equal(gapUse('count', false, 3, null), 0);
    assert.equal(gapUse('time', true, 180, null), 0);
  });
  it('틈 1500분에 180분 → 12%, 틈 0이면 null', () => {
    assert.equal(percentOfGap(180, 1500), 12);
    assert.equal(percentOfGap(180, 0), null);
  });
});

describe('timeStep', () => {
  it('1시간 미만은 10분, 그 위는 30분. 0 아래로 안 감', () => {
    assert.equal(timeStep(0, -1), 0);
    assert.equal(timeStep(50, 1), 60);
    assert.equal(timeStep(60, 1), 90);
    assert.equal(timeStep(60, -1), 50);
    assert.equal(timeStep(90, -1), 60);
  });
});
