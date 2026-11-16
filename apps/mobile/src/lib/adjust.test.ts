/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { amount, headline, slackAfter, withRo } from './adjust.ts';

describe('목표 조정 시트 표시', () => {
  it('조사: 받침·ㄹ 받침·받침 없음', () => {
    assert.equal(withRo('야근'), '야근으로');
    assert.equal(withRo('휴가'), '휴가로');
    assert.equal(withRo('약속'), '약속으로');
    assert.equal(withRo('기타'), '기타로');
    assert.equal(withRo('서울'), '서울로');
    assert.equal(withRo('PT'), 'PT(으)로');
  });

  it('제목 한 줄', () => {
    assert.equal(
      headline({ reason: 'gap_cut', label: '야근', moreLabels: false, cutMinutes: 180 }),
      '야근으로 이번 주 틈이 3시간 줄어듦',
    );
    assert.equal(
      headline({ reason: 'gap_cut', label: '야근', moreLabels: true, cutMinutes: 90 }),
      '야근 등으로 이번 주 틈이 1시간 30분 줄어듦',
    );
    assert.equal(
      headline({ reason: 'behind', label: null, moreLabels: false, cutMinutes: 0 }),
      '남은 목표가 남은 틈보다 많음',
    );
  });

  it('목표 표기와 남은 틈 여유(켠 것만 제안 목표)', () => {
    assert.equal(amount('time', 150), '2시간 30분');
    assert.equal(amount('count', 3), '3회');
    const a = {
      futureGapMinutes: 300,
      items: [
        { challengeId: 'a', remainFromMinutes: 200, remainToMinutes: 120 },
        { challengeId: 'b', remainFromMinutes: 180, remainToMinutes: 100 },
      ],
    } as Parameters<typeof slackAfter>[0];
    assert.equal(slackAfter(a, new Set(['a', 'b'])), 80);
    assert.equal(slackAfter(a, new Set(['a'])), 0);
    assert.equal(slackAfter(a, new Set()), -80);
  });
});
