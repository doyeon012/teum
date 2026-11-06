import { describe, expect, it } from 'vitest';
import { achievedRate, clippedMinutes, deadlineOf, estimateMinutes, finalStreak, mergedMinutes, msRange, progressOf, restAdjustedTarget, streakWeeks, weeksOfMonth } from './aggregate.js';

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

  it('월 00:00 정각에 끝난 기록 — 시간은 일요일 몫(앞 주), 횟수는 끝난 시각 주(다음 주). 두 주에서 두 번 세지 않음(API.md /records 규칙, #124 확인)', () => {
    const r = rec('2026-10-25T23:00:00+09:00', '2026-10-26T00:00:00+09:00');
    const next = msRange('2026-10-26', '2026-11-01');
    expect(progressOf('time', false, null, [r], week)).toBe(60);
    expect(progressOf('time', false, null, [r], next)).toBe(0);
    expect(progressOf('count', false, null, [r], week)).toBe(0);
    expect(progressOf('count', false, null, [r], next)).toBe(1);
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

  it('확정된 주를 만나면 저장값에 더하고 멈춘다(늦은 기록에 안 흔들림)', () => {
    const has = new Set(['2026-10-19', '2026-10-12', '2026-10-05']);
    // 10-12 가 확정 때 연속 5였다면 그 앞 기록은 다시 안 본다
    expect(streakWeeks('2026-10-26', has, new Set(), new Map([['2026-10-12', 5]]))).toBe(6);
    // 확정 때 0이었으면(그 주 기록이 마감 뒤에 올라옴) 늦은 기록이 있어도 0에서 시작
    expect(streakWeeks('2026-10-26', has, new Set(), new Map([['2026-10-12', 0]]))).toBe(1);
  });

  it('확정 연속: 기록 있으면 +1, 없으면 0, 쉬어간 주는 그대로', () => {
    const stored = new Map([['2026-10-12', 3]]);
    expect(finalStreak('2026-10-19', new Set(['2026-10-19']), new Set(), stored)).toBe(4);
    expect(finalStreak('2026-10-19', new Set(), new Set(), stored)).toBe(0);
    expect(finalStreak('2026-10-19', new Set(), new Set(['2026-10-19']), stored)).toBe(3);
    expect(finalStreak('2026-10-19', new Set(['2026-10-19']), new Set(), new Map())).toBe(1); // 첫 주
  });

  it('마감은 끝난 다음 날 12:00 KST, 달성률은 1을 넘지 않고 목표 0이면 없음', () => {
    expect(deadlineOf('2026-10-25').toISOString()).toBe('2026-10-26T03:00:00.000Z');
    expect(deadlineOf('2026-10-31').toISOString()).toBe('2026-11-01T03:00:00.000Z');
    expect(achievedRate(90, 180)).toBe(0.5);
    expect(achievedRate(300, 180)).toBe(1);
    expect(achievedRate(3, 0)).toBeNull();
  });

  it('그 달의 주 = 목요일이 그 달에 든 주', () => {
    // 2026-11: 1일 일요일 → 10-26 주(목 10-29)는 10월, 11-02 ~ 11-23 네 주, 11-30 주(목 12-03)는 12월
    expect(weeksOfMonth('2026-11-01', '2026-11-30')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']);
    // 2026-10: 1일 목요일 → 9-28 주가 10월, 다섯 주
    expect(weeksOfMonth('2026-10-01', '2026-10-31')).toEqual(['2026-09-28', '2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26']);
  });

  it('쉬어간 주만큼 달 목표를 줄인다 — 4주 중 1주면 75%', () => {
    const nov = ['2026-11-01', '2026-11-30'] as const;
    expect(restAdjustedTarget(600, ...nov, new Set())).toBe(600);
    expect(restAdjustedTarget(600, ...nov, new Set(['2026-11-09']))).toBe(450);
    expect(restAdjustedTarget(10, ...nov, new Set(['2026-11-09']))).toBe(8); // 7.5 → 8회
    expect(restAdjustedTarget(600, ...nov, new Set(['2026-10-26', '2026-11-30']))).toBe(600); // 다른 달 주는 안 셈
    expect(restAdjustedTarget(600, ...nov, new Set(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']))).toBe(0);
  });
});
