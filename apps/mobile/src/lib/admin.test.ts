/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { cronLine, lastSeenKo, mdKo } from './admin.ts';

describe('관리자 표시', () => {
  const now = new Date('2026-10-26T03:00:00Z'); // 월 12:00 KST

  it('마지막 접속은 KST 날짜 단위', () => {
    assert.equal(lastSeenKo(null, now), '접속 없음');
    assert.equal(lastSeenKo('2026-10-25T15:30:00Z', now), '오늘'); // 10/26 00:30 KST
    assert.equal(lastSeenKo('2026-10-25T14:30:00Z', now), '어제'); // 10/25 23:30 KST
    assert.equal(lastSeenKo('2026-10-23T03:00:00Z', now), '3일 전');
    assert.equal(mdKo('2026-10-21T16:00:00Z'), '10/22');
  });

  it('크론 한 줄', () => {
    assert.equal(
      cronLine({ name: 'finalize_week', lastRunAt: null, lastOk: null, warn: true }),
      '주·달 확정 · 실행 전',
    );
    assert.equal(
      cronLine({ name: 'finalize_week', lastRunAt: '2026-10-26T03:05:00Z', lastOk: true, warn: false }),
      '주·달 확정 · 10/26 12:05 · 정상',
    );
    assert.equal(
      cronLine({ name: 'cleanup', lastRunAt: '2026-10-26T03:10:00Z', lastOk: false, warn: true }),
      '정리 · 10/26 12:10 · 실패',
    );
    assert.equal(
      cronLine({ name: 'cleanup', lastRunAt: '2026-10-10T03:10:00Z', lastOk: true, warn: true }),
      '정리 · 10/10 12:10 · 1주 넘게 미실행',
    );
  });
});
