/// <reference types="node" />
// node --test — 그리드 칸 계산(순수 함수만, 코드설계 4장).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { BlockInput } from './api.ts';
import { basicBlocks, DEFAULT_BASIC } from './timetable-draft.ts';
import {
  dayAt,
  initialScrollMin,
  layoutPieces,
  pieceAt,
  sameDays,
  slotAt,
  slotRange,
  SLOTS,
} from './timetable-grid.ts';

const fixed = (weekday: number, startMin: number, endMin: number, label = '근무'): BlockInput => ({
  weekday,
  startMin,
  endMin,
  kind: 'fixed',
  label,
});
const WORK = [0, 1, 2, 3, 4].map((d) => fixed(d, 540, 1080));

describe('좌표 → 칸', () => {
  it('30분 칸, 범위 밖은 끝 칸으로', () => {
    assert.equal(SLOTS, 48);
    assert.equal(slotAt(0, 22), 0);
    assert.equal(slotAt(21.9, 22), 0);
    assert.equal(slotAt(22, 22), 1);
    assert.equal(slotAt(-5, 22), 0);
    assert.equal(slotAt(99999, 22), 47);
    assert.equal(dayAt(0, 40), 0);
    assert.equal(dayAt(279, 40), 6);
    assert.equal(dayAt(400, 40), 6);
  });

  it('드래그 범위는 위로 끌어도 같고, 한 칸만 눌러도 30분', () => {
    assert.deepEqual(slotRange(18, 21), { start: 540, end: 660 });
    assert.deepEqual(slotRange(21, 18), { start: 540, end: 660 });
    assert.deepEqual(slotRange(47, 47), { start: 1410, end: 1440 });
  });

  it('처음 스크롤은 기상 30분 전, 0 아래로는 안 감', () => {
    assert.equal(initialScrollMin(420), 390);
    assert.equal(initialScrollMin(10), 0);
  });
});

describe('layoutPieces — 블록을 요일 칸에', () => {
  it('자정 넘는 잠은 두 조각, 일요일 밤은 월요일 칸으로', () => {
    const p = layoutPieces(basicBlocks(DEFAULT_BASIC), []).filter((x) => x.tone === 'sleep');
    assert.equal(p.length, 14);
    const sun = p.filter((x) => x.block.weekday === 6);
    assert.deepEqual(
      sun.map((x) => [x.day, x.start, x.end, x.cont]),
      [
        [6, 1410, 1440, false],
        [0, 0, 420, true],
      ],
    );
  });

  it('톤: 잠 · 기본(식사·준비) · 고정(사용자 일정)', () => {
    const p = layoutPieces(basicBlocks(DEFAULT_BASIC), [fixed(0, 540, 1080)]);
    const mon = p.filter((x) => x.day === 0 && !x.cont);
    assert.equal(mon.find((x) => x.block.label === '준비')?.tone, 'basic');
    assert.equal(mon.find((x) => x.block.label === '점심')?.tone, 'basic');
    assert.equal(mon.find((x) => x.block.label === '근무')?.tone, 'fixed');
  });

  it('근무 안에 든 점심만 옆 띠, 근무 없는 요일 점심은 그대로', () => {
    const p = layoutPieces(basicBlocks(DEFAULT_BASIC), WORK);
    const lunch = (d: number) => p.find((x) => x.day === d && x.block.label === '점심');
    assert.equal(lunch(0)?.side, true);
    assert.equal(lunch(5)?.side, false);
    assert.equal(p.find((x) => x.day === 0 && x.block.label === '아침')?.side, false);
  });

  it('고정 일정 조각은 원래 배열 위치를 기억한다', () => {
    const p = layoutPieces([], [fixed(2, 1320, 1500, '야간')]);
    assert.deepEqual(
      p.map((x) => [x.day, x.start, x.end, x.ref]),
      [
        [2, 1320, 1440, { source: 'fixed', index: 0 }],
        [3, 0, 60, { source: 'fixed', index: 0 }],
      ],
    );
  });
});

describe('pieceAt — 누른 자리', () => {
  const p = layoutPieces(basicBlocks(DEFAULT_BASIC), WORK);
  it('근무 칸 가운데는 근무, 오른쪽 띠면 점심', () => {
    assert.equal(pieceAt(p, 0, 750, false)?.block.label, '근무');
    assert.equal(pieceAt(p, 0, 750, true)?.block.label, '점심');
  });
  it('빈 칸은 null, 블록 끝 분은 비어 있음', () => {
    assert.equal(pieceAt(p, 5, 600, false), null);
    assert.equal(pieceAt(p, 0, 1080, false), null);
  });
  it('새벽은 전날 잠의 이어진 조각', () => {
    const hit = pieceAt(p, 1, 60, false);
    assert.equal(hit?.tone, 'sleep');
    assert.equal(hit?.cont, true);
  });
});

describe('sameDays — 고칠 때 잠글 요일', () => {
  it('같은 이름·시각인 다른 요일만, 자기 요일·다른 시각은 빼고', () => {
    const list = [...WORK, fixed(5, 540, 720), fixed(6, 540, 1080, '교회')];
    assert.deepEqual(sameDays(list, 0), [1, 2, 3, 4]);
    assert.deepEqual(sameDays(list, 5), []);
  });
});
