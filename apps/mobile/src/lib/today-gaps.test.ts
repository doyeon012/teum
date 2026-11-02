/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { bundleKo, gapState, hhmm, kstNowMin, kstToday } from './today-gaps.ts';

describe('오늘 비는 시간 표시(#96)', () => {
  it('분 → 07:30, 24:00', () => {
    assert.equal(hhmm(450), '07:30');
    assert.equal(hhmm(0), '00:00');
    assert.equal(hhmm(1440), '24:00');
  });
  it('지금이 든 구간은 now, 끝난 건 past(끝 시각 정각부터), 아직은 later', () => {
    const p = { startMin: 1140, endMin: 1350 };
    assert.equal(gapState(p, 1100), 'later');
    assert.equal(gapState(p, 1140), 'now');
    assert.equal(gapState(p, 1349), 'now');
    assert.equal(gapState(p, 1350), 'past');
  });
  it('서버 시각 기준 KST 분 — 폰 시계가 5분 늦어도 같은 값', () => {
    const server = Date.parse('2026-11-02T10:30:00Z'); // 19:30 KST
    assert.equal(kstNowMin(server, 0), 1170);
    assert.equal(kstNowMin(server - 5 * 60_000, 5 * 60_000), 1170);
  });
  it('KST 오늘 — UTC 15시가 넘으면 다음 날(자정 넘김 감지)', () => {
    assert.equal(kstToday(Date.parse('2026-11-02T14:59:00Z'), 0), '2026-11-02');
    assert.equal(kstToday(Date.parse('2026-11-02T15:00:00Z'), 0), '2026-11-03');
  });
  it('묶음 이름 — 그 밖은 비움', () => {
    assert.equal(bundleKo('commute'), '출퇴근');
    assert.equal(bundleKo('other'), '');
  });
});
