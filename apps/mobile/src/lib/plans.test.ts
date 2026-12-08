/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { freeSpan, lengthOptions, nextPlanByChallenge, planWhen, progressText, todayPlan } from './plans.ts';

const p = (weekday: number, startMin: number, endMin: number, done = false, challengeId = 'a') => ({
  weekday,
  startMin,
  endMin,
  done,
  challengeId,
});

describe('틈 계획(#207)', () => {
  it('오늘 계획 — 안 했고 안 끝난 것 중 가장 이른 것', () => {
    const plans = [p(4, 1180, 1320), p(4, 600, 660), p(5, 780, 900)];
    assert.deepEqual(todayPlan(plans, 4, 500), { plan: plans[1], now: false });
    assert.deepEqual(todayPlan(plans, 4, 630), { plan: plans[1], now: true });
    assert.deepEqual(todayPlan(plans, 4, 700), { plan: plans[0], now: false }); // 지난 계획은 건너뜀
    assert.equal(todayPlan(plans, 4, 1320), null);
    assert.equal(todayPlan([p(4, 1180, 1320, true)], 4, 600), null); // 이미 한 계획
    assert.equal(todayPlan(plans, 3, 600), null);
  });

  it('새 계획 자리 — 조각 안 계획 뒤부터, 다 찼으면 없음', () => {
    const piece = { weekday: 5, startMin: 780, endMin: 1140 };
    assert.deepEqual(freeSpan(piece, []), { startMin: 780, endMin: 1140 });
    assert.deepEqual(freeSpan(piece, [p(5, 780, 900)]), { startMin: 900, endMin: 1140 });
    assert.deepEqual(freeSpan(piece, [p(4, 780, 900), p(5, 600, 700)]), { startMin: 780, endMin: 1140 }); // 다른 요일 · 조각 밖
    assert.equal(freeSpan(piece, [p(5, 780, 1140)]), null);
  });

  it('얼마나 칩 — 자리보다 짧은 것 + 전부', () => {
    assert.deepEqual(
      lengthOptions(140).map((o) => o.label),
      ['30분', '1시간', '2시간', '틈 전부'],
    );
    assert.deepEqual(lengthOptions(60), [
      { label: '30분', minutes: 30 },
      { label: '틈 전부', minutes: 60 },
    ]);
    assert.deepEqual(lengthOptions(20), [{ label: '20분', minutes: 20 }]);
  });

  it('글자 — 언제 · 진행', () => {
    assert.equal(planWhen(p(4, 1180, 1320), 4), '오늘 19:40');
    assert.equal(planWhen(p(5, 780, 900), 4), '토 13:00');
    assert.equal(progressText({ target: 2, progress: 1, count: true }), '2회 중 1회');
    assert.equal(progressText({ target: 120, progress: 30, count: false }), '2시간 중 30분');
    assert.equal(progressText({ target: null, progress: 45, count: false }), '45분');
  });

  it('챌린지마다 다음 계획 하나', () => {
    const plans = [p(4, 1180, 1320, false, 'a'), p(5, 780, 900, false, 'a'), p(3, 600, 700, false, 'b'), p(5, 900, 960, true, 'c')];
    const m = nextPlanByChallenge(plans, 4, 600);
    assert.equal(m.get('a'), plans[0]);
    assert.equal(m.has('b'), false); // 지난 요일
    assert.equal(m.has('c'), false); // 이미 함
    assert.equal(nextPlanByChallenge(plans, 4, 1330).get('a'), plans[1]); // 오늘 것은 끝나서 다음 것
  });
});
