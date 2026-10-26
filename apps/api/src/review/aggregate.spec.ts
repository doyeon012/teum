import { describe, expect, it } from 'vitest';
import { clippedMinutes, estimateMinutes, mergedMinutes, msRange, progressOf, streakWeeks } from './aggregate.js';

const at = (s: string) => new Date(s);
const rec = (s: string, e: string, qty = 1) => ({ startedAt: at(s), endedAt: at(e), qty });
const week = msRange('2026-10-19', '2026-10-25'); // 월~일 KST

describe('aggregate', () => {
  it('자정·주를 넘는 기록은 기간 경계로 잘라 센다', () => {
    const r = rec('2026-10-25T23:40:00+09:00', '2026-10-26T00:20:00+09:00'); // 일 → 월
    expect(clippedMinutes(r, week)).toBe(20);
    expect(clippedMinutes(r, msRange('2026-10-26', '2026-11-01'))).toBe(20);
  });

  it('겹치는 기록은 한 번만(채움률·남은 틈)', () => {
    const a = rec('2026-10-20T20:00:00+09:00', '2026-10-20T21:00:00+09:00');
    const b = rec('2026-10-20T20:30:00+09:00', '2026-10-20T21:30:00+09:00');
    const c = rec('2026-10-21T08:00:00+09:00', '2026-10-21T08:15:00+09:00');
    expect(mergedMinutes([a, b, c], week)).toBe(105);
    expect(progressOf('time', false, null, [a, b], week)).toBe(120); // 같은 챌린지 진행은 그냥 더함
  });

  it('횟수는 끝난 시각 쪽 주에, 횟수+최소는 최소 이상만, 습관은 길이 무관', () => {
    const sun = rec('2026-10-25T23:50:00+09:00', '2026-10-26T00:10:00+09:00', 2); // 끝은 다음 주
    const short = rec('2026-10-20T10:00:00+09:00', '2026-10-20T10:20:00+09:00');
    const ok = rec('2026-10-21T10:00:00+09:00', '2026-10-21T10:30:00+09:00');
    expect(progressOf('count', false, null, [sun], week)).toBe(0);
    expect(progressOf('count', false, null, [sun], msRange('2026-10-26', '2026-11-01'))).toBe(2);
    expect(progressOf('count_min', false, 30, [short, ok], week)).toBe(1);
    const habit = rec('2026-10-20T10:00:00+09:00', '2026-10-20T10:00:00+09:00');
    expect(progressOf('count', true, null, [habit], week)).toBe(1);
  });

  it('방금 끝 추정: 1회 최소 → 최근 3번 평균(5분 단위) → 30분', () => {
    expect(estimateMinutes('count_min', false, 45, [10])).toBe(45);
    expect(estimateMinutes('time', false, null, [22, 18, 30, 90])).toBe(25); // 70/3 = 23.3 → 25
    expect(estimateMinutes('time', false, null, [])).toBe(30);
    expect(estimateMinutes('time', true, null, [])).toBe(0);
    expect(estimateMinutes('count', false, null, [])).toBe(0);
  });

  it('연속 주: 이번 주 없으면 지난 주부터, 쉬어간 주는 건너뜀', () => {
    const has = new Set(['2026-10-12', '2026-10-05', '2026-09-21']);
    expect(streakWeeks('2026-10-19', has)).toBe(2);
    expect(streakWeeks('2026-10-19', new Set([...has, '2026-10-19']))).toBe(3);
    expect(streakWeeks('2026-10-19', has, new Set(['2026-09-28']))).toBe(3);
    expect(streakWeeks('2026-10-19', new Set())).toBe(0);
  });
});
