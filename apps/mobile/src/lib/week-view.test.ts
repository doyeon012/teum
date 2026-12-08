/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dayIndex, dayLabel, hoursShort, leftMinutes, nextGap, tableBlocks, tableHours } from './week-view.ts';

describe('이번 주 고른 날(#149)', () => {
  it('주 안 칸', () => {
    assert.equal(dayIndex('2026-11-09', '2026-11-10'), 1);
    assert.equal(dayIndex('2026-11-09', '2026-11-15'), 6);
  });
  it('이름: 오늘 · 내일 · 요일', () => {
    assert.equal(dayLabel(1, 1), '오늘');
    assert.equal(dayLabel(2, 1), '내일');
    assert.equal(dayLabel(4, 1), '금요일');
  });
  it('막대 위 숫자', () => {
    assert.equal(hoursShort(270), '4시간\n30분');
    assert.equal(hoursShort(15), '15분');
    assert.equal(hoursShort(120), '2시간');
    assert.equal(hoursShort(0), '–');
  });
});

describe('이번 주 세 칸(#165 시안 R3)', () => {
  const wk = (d: number) => [
    { weekday: d, startMin: 480, endMin: 540 },
    { weekday: d, startMin: 1080, endMin: 1140 },
    { weekday: d, startMin: 1170, endMin: 1320 },
  ];
  const pieces = [0, 1, 2, 3].flatMap(wk);
  it('남은 틈 = 오늘 지금 뒤 + 다음 날들', () => {
    assert.equal(leftMinutes(pieces, 2, 900), 60 + 150 + 270); // 수 15시 → 수 18–19 · 19:30–22 + 목
    assert.equal(leftMinutes(pieces, 2, 1110), 30 + 150 + 270); // 18:30 — 든 조각은 남은 만큼
    assert.equal(leftMinutes(pieces, null, 0), 270 * 4);
    assert.equal(leftMinutes(pieces, 6, 0), 0);
  });
});

describe('시간표 탭(11-18)', () => {
  const blk = (weekday: number, startMin: number, endMin: number, kind: string, label: string) => ({
    weekday,
    startMin,
    endMin,
    kind,
    label,
  });
  it('내 일정 · 출퇴근 · 이번 주만 다른 일정만, 자정 넘으면 다음 날 아침으로 나눈다', () => {
    const out = tableBlocks(
      [
        blk(0, 540, 1080, 'fixed', '근무'),
        blk(0, 1380, 1860, 'sleep', '잠'),
        blk(0, 420, 450, 'fixed', '준비'),
        blk(1, 720, 780, 'meal', '점심'),
        blk(2, 1320, 1560, 'fixed', '야간'),
        blk(6, 1320, 1560, 'fixed', '야간'),
        blk(3, 480, 540, 'commute', '출근'),
      ],
      [{ date: '2026-11-21', startMin: 600, endMin: 720, label: '운동' }],
      '2026-11-16',
    );
    assert.deepEqual(
      out.map((b) => `${b.weekday} ${b.label} ${b.startMin}-${b.endMin}`),
      ['0 근무 540-1080', '2 야간 1320-1440', '3 야간 0-120', '3 출근 480-540', '5 운동 600-720', '6 야간 1320-1440'],
    );
  });
  it('세로 범위: 8~24시, 더 이른 게 있으면 그 정시부터', () => {
    assert.deepEqual(tableHours([]), { from: 8, to: 24 });
    assert.deepEqual(tableHours([{ startMin: 410, endMin: 1430 }]), { from: 6, to: 24 });
    assert.deepEqual(tableHours([{ startMin: 0, endMin: 0 }]), { from: 8, to: 24 }); // 길이 0 은 무시
  });
  it('쉬기 · 쉬는 날은 rest 칸으로, 같은 요일에선 일정보다 먼저(아래에 깔림)', () => {
    const out = tableBlocks(
      [
        blk(6, 630, 1020, 'fixed', '교회'),
        blk(6, 780, 1080, 'rest', '쉬는 날'),
        blk(0, 1320, 1500, 'rest', '쉬기'),
      ],
      [],
      '2026-11-16',
    );
    assert.deepEqual(
      out.map((b) => `${b.weekday} ${b.label} ${b.startMin}-${b.endMin}${b.rest ? ' rest' : ''}`),
      ['0 쉬기 1320-1440 rest', '1 쉬기 0-60 rest', '6 쉬는 날 780-1080 rest', '6 교회 630-1020'],
    );
  });
  it('다음 틈: 지금 든 조각 → 오늘 뒤 → 다음 날, 없으면 null', () => {
    const p = [
      { weekday: 1, startMin: 1140, endMin: 1380 },
      { weekday: 3, startMin: 480, endMin: 540 },
    ];
    assert.deepEqual(nextGap(p, 1, 1200), { piece: p[0], now: true, today: true });
    assert.deepEqual(nextGap(p, 1, 600), { piece: p[0], now: false, today: true });
    assert.deepEqual(nextGap(p, 1, 1390), { piece: p[1], now: false, today: false });
    assert.equal(nextGap(p, 4, 0), null);
  });
});
