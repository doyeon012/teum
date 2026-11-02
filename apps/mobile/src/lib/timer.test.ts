/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { clockOffset, elapsedMs, elapsedText, staleMinutes, staleText, tooOldToSave } from './timer.ts';

describe('타이머 표시', () => {
  it('경과는 서버 시각 기준 — 폰 시계가 5분 늦어도 같은 값', () => {
    const start = '2026-10-26T12:00:00.000Z';
    const server = Date.parse('2026-10-26T12:10:00.000Z');
    const slowPhone = server - 5 * 60_000;
    const off = clockOffset(new Date(server).toISOString(), slowPhone);
    assert.equal(off, 5 * 60_000);
    assert.equal(elapsedMs(start, off, slowPhone + 1000), 10 * 60_000 + 1000);
    assert.equal(clockOffset(undefined, slowPhone), 0);
    assert.equal(elapsedMs(start, 0, Date.parse(start) - 5000), 0); // 시작 전으로 안 감
  });

  it('1시간 전엔 mm:ss, 그 뒤엔 3h 50m', () => {
    assert.equal(elapsedText(0), '00:00');
    assert.equal(elapsedText((12 * 60 + 34) * 1000), '12:34');
    assert.equal(elapsedText(3_600_000), '1h');
    assert.equal(elapsedText((3 * 60 + 50) * 60_000 + 59_000), '3h 50m');
  });

  it('24번 미리 채움: 추정 길이를 켜진 시간·24시간 안으로', () => {
    assert.equal(staleMinutes(80, 9 * 3_600_000), 80);
    assert.equal(staleMinutes(80, 30 * 60_000), 30);
    assert.equal(staleMinutes(2000, 30 * 3_600_000), 1440);
    assert.equal(staleMinutes(0, 7 * 3_600_000), 0); // 횟수만·습관
  });

  it('6시간 넘으면 줄·시트 같은 말: 48시간 전 "N시간째", 그 뒤 "N일째"', () => {
    assert.equal(elapsedText(5 * 3_600_000 + 59 * 60_000), '5h 59m');
    assert.equal(elapsedText(6 * 3_600_000), '6시간째');
    assert.equal(staleText(26 * 3_600_000 + 30 * 60_000), '26시간째');
    assert.equal(staleText(47 * 3_600_000 + 59 * 60_000), '47시간째');
    assert.equal(staleText(48 * 3_600_000), '2일째');
    assert.equal(staleText(240 * 3_600_000), '10일째');
  });

  it('지난 주 월요일 0시(KST) 전에 켰으면 저장 못 함 — 시작 기준', () => {
    const week = '2026-11-02'; // 지난 주 시작 = 10-26 00:00 KST = 10-25 15:00Z
    assert.equal(tooOldToSave('2026-10-26T00:00:00+09:00', week), false);
    assert.equal(tooOldToSave('2026-10-25T23:59:00+09:00', week), true); // 끝이 지난 주로 넘어와도 하루 가까운 가짜 기록이 돼서 지우기만
    assert.equal(tooOldToSave('2026-10-25T00:30:00+09:00', week), true);
    assert.equal(tooOldToSave('2026-10-23T10:44:00+09:00', week), true);
  });
});
