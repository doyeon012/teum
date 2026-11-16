/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDaysIso, adjustLine, initialChoices, resultLine, streakLine, weekRangeKo } from './review.ts';

const mk = (o: Partial<Parameters<typeof resultLine>[0]>) =>
  ({
    id: 'a',
    name: '독서',
    measure: 'time',
    period: 'week',
    isHabit: false,
    target: 180,
    minSessionMinutes: null,
    progress: 120,
    achievedRate: 0.67,
    shortfall: 60,
    outcome: null,
    archived: false,
    choosable: true,
    ...o,
  }) as Parameters<typeof resultLine>[0];
const ko = (m: number) => `${m}분`;

describe('review 표시', () => {
  it('주 범위: 달이 바뀌면 양쪽에 달', () => {
    assert.equal(weekRangeKo('2026-10-19', '2026-10-25'), '10월 19일 – 25일');
    assert.equal(weekRangeKo('2026-10-26', '2026-11-01'), '10월 26일 – 11월 1일');
    assert.equal(addDaysIso('2026-10-26', -7), '2026-10-19');
  });

  it('결과 한 줄: 진행/목표, 다 채움 ✓, 목표 0은 사실만, 횟수는 회', () => {
    assert.equal(resultLine(mk({}), ko), '120분 / 180분');
    assert.equal(resultLine(mk({ achievedRate: 1, progress: 200 }), ko), '✓ 180분 완료');
    assert.equal(resultLine(mk({ achievedRate: null, target: 0, progress: 60 }), ko), '60분 기록');
    assert.equal(resultLine(mk({ measure: 'count', target: 5, progress: 2, achievedRate: 0.4 }), ko), '2회 / 5회');
    assert.equal(resultLine(mk({ period: 'month', achievedRate: 0.2 }), ko), '달 목표 120분 / 180분');
  });

  it('고르기 첫 값은 고른 것 또는 여기까지, 고를 수 없는 건 빠짐', () => {
    assert.deepEqual(
      initialChoices([mk({ id: 'a' }), mk({ id: 'b', outcome: 'carry' }), mk({ id: 'c', choosable: false })]),
      { a: 'stop', b: 'carry' },
    );
  });

  it('연속: 첫 주는 시작, 0이면 조용히(최고만), 최고와 같으면 최고 기록', () => {
    assert.equal(streakLine(1, 1, true), '연속 1주 시작');
    assert.equal(streakLine(0, 0, false), null);
    assert.equal(streakLine(0, 4, false), '최고 4주 연속');
    assert.equal(streakLine(3, 5, false), '3주 연속 · 최고 5주');
    assert.equal(streakLine(5, 5, false), '5주 연속 · 최고 기록');
  });

  it('목표 조정 이력 한 줄 — 조정 안 했으면 없음', () => {
    const km = (m: number) => `${Math.floor(m / 60)}h${m % 60 ? `${m % 60}m` : ''}`;
    assert.equal(
      adjustLine({ measure: 'time', isHabit: false, target: 150, originalTarget: 180 }, km),
      '3h → 2h30m 조정',
    );
    assert.equal(
      adjustLine({ measure: 'count_min', isHabit: false, target: 3, originalTarget: 4 }, km),
      '4회 → 3회 조정',
    );
    assert.equal(adjustLine({ measure: 'time', isHabit: false, target: 180, originalTarget: null }, km), null);
  });
});
