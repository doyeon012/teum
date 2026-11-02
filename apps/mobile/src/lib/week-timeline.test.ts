/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { hourRange, recordSegs, todayCol } from './week-timeline.ts';

const W = '2026-11-02'; // 월
const kst = (d: string, hm: string) => `${d}T${hm}:00+09:00`;

describe('이번 주 타임라인(#36)', () => {
  it('하루 안 기록은 한 조각', () => {
    const [s] = recordSegs([{ startedAt: kst('2026-11-03', '19:00'), endedAt: kst('2026-11-03', '20:30') }], W);
    assert.deepEqual([s!.day, s!.start, s!.end, s!.cont], [1, 1140, 1230, false]);
  });
  it('자정 넘는 기록은 두 날 칸으로(뒤 조각은 이어짐)', () => {
    const segs = recordSegs([{ startedAt: kst('2026-11-04', '23:30'), endedAt: kst('2026-11-05', '00:30') }], W);
    assert.deepEqual(
      segs.map((s) => [s.day, s.start, s.end, s.cont]),
      [
        [2, 1410, 1440, false],
        [3, 0, 30, true],
      ],
    );
  });
  it('지난주 일요일 밤에 시작한 기록은 이번 주 월요일 조각만', () => {
    const segs = recordSegs([{ startedAt: kst('2026-11-01', '23:30'), endedAt: kst('2026-11-02', '00:30') }], W);
    assert.deepEqual(
      segs.map((s) => [s.day, s.start, s.end, s.cont]),
      [[0, 0, 30, true]],
    );
  });
  it('0분 기록도 누를 수 있게 2분', () => {
    const [s] = recordSegs([{ startedAt: kst('2026-11-02', '10:00'), endedAt: kst('2026-11-02', '10:00') }], W);
    assert.equal(s!.end - s!.start, 2);
  });
  it('시간 범위: 기본 6~24시, 더 이른 게 있으면 넓힘', () => {
    assert.deepEqual(hourRange([]), { from: 6, to: 24 });
    assert.deepEqual(hourRange([{ day: 0, start: 300, end: 400 }]), { from: 5, to: 24 });
  });
  it('오늘 칸', () => {
    assert.equal(todayCol(W, Date.parse(kst('2026-11-04', '12:00')), 0), 2);
    assert.equal(todayCol(W, Date.parse(kst('2026-11-10', '12:00')), 0), -1);
  });
});
