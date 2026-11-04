import { describe, expect, it } from 'vitest';
import { expiresAt, nextSendAt, timerNags } from './schedule.js';

const kst = (s: string) => new Date(`${s}+09:00`);

describe('알림 시각', () => {
  it('다음 그 요일·정시(KST) — 2시간 여유 안이면 이번 주 것(조금 늦게라도 감)', () => {
    // 2026-11-04 수 10:00 → 일요일 20:00 은 11-08
    expect(nextSendAt(6, 20, kst('2026-11-04T10:00:00')).toISOString()).toBe(kst('2026-11-08T20:00:00').toISOString());
    // 일 20:05 에 처음 채움 → 방금 지난 20:00 도 이번 주 것으로
    expect(nextSendAt(6, 20, kst('2026-11-08T20:05:00')).toISOString()).toBe(kst('2026-11-08T20:00:00').toISOString());
    // 일 23:00 → 2시간 넘게 지남 → 다음 주
    expect(nextSendAt(6, 20, kst('2026-11-08T23:00:00')).toISOString()).toBe(kst('2026-11-15T20:00:00').toISOString());
    // 월 7시 — 일요일 밤에 채우면 바로 다음 날
    expect(nextSendAt(0, 7, kst('2026-11-08T23:00:00')).toISOString()).toBe(kst('2026-11-09T07:00:00').toISOString());
  });

  it('만료 — 일요일 것은 월 12:00, 월요일 틈은 그날 밤(화요일에 안 감)', () => {
    expect(expiresAt('sunday_review', kst('2026-11-08T20:00:00')).toISOString()).toBe(
      kst('2026-11-09T12:00:00').toISOString(),
    );
    expect(expiresAt('monday_gap', kst('2026-11-09T07:00:00')).toISOString()).toBe(
      kst('2026-11-09T23:59:59').toISOString(),
    );
  });

  it('타이머 — 2시간·4시간 두 번, 앞 것은 4시간에 만료', () => {
    const t = timerNags(kst('2026-11-04T09:00:00'));
    expect(t.map((x) => [x.hours, x.sendAt.toISOString(), x.expiresAt.toISOString()])).toEqual([
      [2, kst('2026-11-04T11:00:00').toISOString(), kst('2026-11-04T13:00:00').toISOString()],
      [4, kst('2026-11-04T13:00:00').toISOString(), kst('2026-11-04T15:00:00').toISOString()],
    ]);
  });
});
