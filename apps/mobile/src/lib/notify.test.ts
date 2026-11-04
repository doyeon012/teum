/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isAppPath, prefsSummary, stepHour, whenText } from './notify.ts';

describe('알림 설정 표시', () => {
  it('요일·정시 — 타이머는 없음', () => {
    assert.equal(whenText(6, 20), '일 20시');
    assert.equal(whenText(0, 7), '월 7시');
    assert.equal(whenText(null, null), null);
  });

  it('설정 한 줄 — 켜진 것만', () => {
    const prefs = [
      { kind: 'sunday_review', enabled: true, weekday: 6, hour: 20 },
      { kind: 'monday_gap', enabled: true, weekday: 0, hour: 7 },
      { kind: 'timer_nag', enabled: true, weekday: null, hour: null },
      { kind: 'sunday_group', enabled: false, weekday: 6, hour: 21 },
      { kind: 'midweek_nudge', enabled: false, weekday: 3, hour: 20 },
    ];
    assert.equal(prefsSummary(prefs), '일 20시 회고 · 월 7시 틈 · 타이머');
    assert.equal(prefsSummary(prefs.map((p) => ({ ...p, enabled: false }))), '모두 꺼짐');
  });

  it('정시는 0~23 을 돈다', () => {
    assert.equal(stepHour(23, 1), 0);
    assert.equal(stepHour(0, -1), 23);
  });
});

describe('알림 data.url', () => {
  it('앱 안 경로만 — // 와 /\\ 는 외부 링크로 열려 막음(#90)', () => {
    assert.equal(isAppPath('/review'), true);
    assert.equal(isAppPath('/week?x=1'), true);
    assert.equal(isAppPath('//evil.example/login'), false);
    assert.equal(isAppPath('/\\evil.example'), false);
    assert.equal(isAppPath('https://evil.example'), false);
    assert.equal(isAppPath(undefined), false);
  });
});
