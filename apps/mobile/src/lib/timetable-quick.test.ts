/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { BlockInput } from './api.ts';
import {
  copyDay,
  endSlots,
  isMove,
  lostBy,
  moveKind,
  parseRecent,
  presetOf,
  pushRecent,
  startSlots,
} from './timetable-quick.ts';

const b = (weekday: number, label: string, startMin: number, endMin: number, kind: BlockInput['kind'] = 'fixed') =>
  ({ weekday, label, startMin, endMin, kind }) as BlockInput;

describe('요일 묶음(#164)', () => {
  it('7개 상태가 묶음과 같으면 그 칩', () => {
    assert.equal(presetOf([1, 3]), 'tt');
    assert.equal(presetOf([4, 2, 0]), 'mwf');
    assert.equal(presetOf([0, 1, 2, 3, 4]), 'wd');
    assert.equal(presetOf([0, 1]), null);
  });
});

describe('시각 칸(#164)', () => {
  it('시작은 10분 칸 144개, 끝은 시작 뒤 10분~12시간', () => {
    assert.equal(startSlots().length, 144);
    const e = endSlots(23 * 60);
    assert.equal(e[0], 23 * 60 + 10);
    assert.equal(e.at(-1), 35 * 60); // 다음 날 11:00
  });
  it('칸에 안 맞는 시작은 다음 칸부터, until 은 자르고 칸에 안 맞으면 끝 칸으로 붙인다(#165 2차)', () => {
    assert.equal(endSlots(18 * 60 + 7)[0], 18 * 60 + 10);
    const now = 19 * 60 + 23;
    const e = endSlots(18 * 60, 24 * 60, now);
    assert.equal(e.at(-2), 19 * 60 + 20);
    assert.equal(e.at(-1), now);
    assert.equal(endSlots(22 * 60, 12 * 60, 1440).at(-1), 1440); // 이번 주만 다른 일정 — 24:00 까지
    assert.deepEqual(startSlots(60), [0, 10, 20, 30, 40, 50]);
  });
});

describe('하루 통째 복사(#164)', () => {
  const fixed = [
    b(0, '근무', 540, 1080),
    b(0, '운동', 1140, 1200),
    b(1, '학원', 1140, 1260),
    b(2, '출근', 480, 540, 'commute'),
  ];
  it('월 → 화·수: 화·수에 있던 내 일정은 바뀌고 월은 그대로', () => {
    const out = copyDay(fixed, 0, [1, 2]);
    assert.deepEqual(
      out.filter((x) => x.weekday === 1).map((x) => x.label),
      ['근무', '운동'],
    );
    assert.deepEqual(
      out.filter((x) => x.weekday === 2).map((x) => x.label),
      ['근무', '운동'],
    );
    assert.equal(out.filter((x) => x.weekday === 0).length, 2);
    assert.equal(lostBy(fixed, 0, [1, 2]), 2); // 학원 · 출근
  });
  it('자기 요일을 골라도 두 번 넣지 않는다', () => {
    assert.equal(copyDay(fixed, 0, [0]).length, fixed.length);
  });
});

describe('최근에 넣은 것(#164)', () => {
  it('같은 건 앞으로, 4개까지', () => {
    let l = pushRecent([], { label: '운동', days: [1, 3], start: 1140, end: 1200 });
    l = pushRecent(l, { label: '학원', days: [0], start: 1140, end: 1260 });
    l = pushRecent(l, { label: '운동', days: [3, 1], start: 1140, end: 1200 });
    assert.deepEqual(
      l.map((x) => x.label),
      ['운동', '학원'],
    );
    for (let i = 0; i < 5; i++) l = pushRecent(l, { label: `x${i}`, days: [i], start: 0, end: 60 });
    assert.equal(l.length, 4);
  });
  it('깨진 값은 빈 목록', () => {
    assert.deepEqual(parseRecent('{'), []);
    assert.deepEqual(parseRecent('[{"label":1}]'), []);
  });
});

describe('이동 칸(#209)', () => {
  it('출근 · 퇴근 이름이거나 예전 commute 칸이면 이동 칸', () => {
    assert.equal(isMove('출근'), true);
    assert.equal(isMove(' 퇴근 '), true);
    assert.equal(isMove('근무'), false);
    assert.equal(isMove('지하철', 'commute'), true);
  });
  it('기본은 고정, 켠 칸만 commute — 이동 칸이 아니면 켜도 고정', () => {
    assert.equal(moveKind('출근', false), 'fixed');
    assert.equal(moveKind('출근', true), 'commute');
    assert.equal(moveKind('근무', true), 'fixed');
    assert.equal(moveKind('지하철', false, 'commute'), 'fixed');
  });
});
