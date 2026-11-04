import { describe, expect, it } from 'vitest';
import { computeGap } from './gap.js';
import { shiftExceptions, type ShiftDef } from './shifts.js';

const D: ShiftDef = {
  workStartMin: 7 * 60,
  workEndMin: 15 * 60 + 30,
  sleepStartMin: null,
  sleepEndMin: null,
  sleepDayOffset: 0,
};
const E: ShiftDef = {
  workStartMin: 15 * 60,
  workEndMin: 23 * 60 + 30,
  sleepStartMin: null,
  sleepEndMin: null,
  sleepDayOffset: 0,
};
const N: ShiftDef = {
  workStartMin: 23 * 60,
  workEndMin: 7 * 60 + 30,
  sleepStartMin: 8 * 60,
  sleepEndMin: 15 * 60,
  sleepDayOffset: 1,
};
const OFF: ShiftDef = {
  workStartMin: null,
  workEndMin: null,
  sleepStartMin: null,
  sleepEndMin: null,
  sleepDayOffset: 0,
};
const W = '2026-11-02'; // 월
const day = (i: number) => `2026-11-0${2 + i}`;

describe('근무표 → 바빠요 구간', () => {
  it('낮 근무는 그날, 밤 근무는 자정에서 나눠 다음 날까지, 근무 뒤 잠은 다음 날', () => {
    expect(shiftExceptions([{ date: day(0), code: D }], W)).toEqual([
      { weekday: 0, startMin: 420, endMin: 930, removes: false },
    ]);
    expect(shiftExceptions([{ date: day(5), code: N }], W)).toEqual([
      { weekday: 5, startMin: 1380, endMin: 1440, removes: false },
      { weekday: 6, startMin: 0, endMin: 450, removes: false },
      { weekday: 6, startMin: 480, endMin: 900, removes: false },
    ]);
    expect(shiftExceptions([{ date: day(0), code: OFF }], W)).toEqual([]);
  });

  it('지난 주 일요일 N 은 이번 주 월요일 몫만, 이번 주 일요일 N 의 다음 날 몫은 버림', () => {
    expect(shiftExceptions([{ date: '2026-11-01', code: N }], W)).toEqual([
      { weekday: 0, startMin: 0, endMin: 450, removes: false },
      { weekday: 0, startMin: 480, endMin: 900, removes: false },
    ]);
    expect(shiftExceptions([{ date: day(6), code: N }], W)).toEqual([
      { weekday: 6, startMin: 1380, endMin: 1440, removes: false },
    ]);
  });

  it('간호사 지은의 한 주(D D E E OFF N N) — 코드 7개로 틈이 계산된다', () => {
    const codes = [D, D, E, E, OFF, N, N];
    const ex = shiftExceptions(
      codes.map((code, i) => ({ date: day(i), code })),
      W,
    );
    const base = computeGap([], false); // 시간표 블록 없이(근무표만) — 바쁜 시간이 늘어난 만큼 틈이 준다
    const g = computeGap([], false, ex);
    const busy = (510 + 510 + 510 + 510 + 0 + (60 + 450 + 420) + 60) * 1; // D·D·E·E·OFF·N(토 23–24 + 일 0–7:30 + 일 잠 8–15)·N(일 23–24)
    expect(base.gapMinutes - g.gapMinutes).toBe(busy);
    expect(g.days[4]).toBe(base.days[4]); // OFF 날은 그대로
  });
});
