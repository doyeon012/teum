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
  moveClash,
  movedBlock,
  onGrip,
  pieceAt,
  sameDays,
  sheetBlocks,
  slotAt,
  slotRange,
  SLOTS,
  snapDelta,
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

describe('sheetBlocks — 일정 시트가 넣을 블록', () => {
  const b = { startMin: 540, endMin: 600, kind: 'fixed' as const, label: '운동' };
  it('고칠 때 그 요일은 남기고, 같은 일정이 이미 있는 요일은 건너뜀(11-16 원래 블록이 사라지던 버그)', () => {
    // 수(2)를 고치며 토(5)에도 — 목(3)은 이미 같은 일정
    assert.deepEqual(
      sheetBlocks([2, 3, 5], [2, 3], 2, b).map((x) => x.weekday),
      [2, 5],
    );
    assert.deepEqual(
      sheetBlocks([2], [2], 2, b).map((x) => x.weekday),
      [2],
    );
  });
  it('새로 넣을 땐 고른 요일 전부', () => {
    assert.deepEqual(
      sheetBlocks([0, 1], [], null, b).map((x) => x.weekday),
      [0, 1],
    );
  });
});

describe('있는 블록 끌기 (#169)', () => {
  it('끈 거리 → 15분 단위 (칸 22px = 30분)', () => {
    assert.equal(snapDelta(0, 22), 0);
    assert.equal(snapDelta(5, 22), 0);
    assert.equal(snapDelta(6, 22), 15);
    assert.equal(snapDelta(44, 22), 60);
    assert.equal(snapDelta(-12, 22), -15);
  });

  it('옮기기 = 길이 그대로, 다른 요일로, 그날 안에서 멈춤', () => {
    const b = fixed(0, 540, 1080);
    assert.deepEqual(movedBlock(b, { mode: 'move', dDay: 1, dMin: 60 }), fixed(1, 600, 1140));
    assert.deepEqual(movedBlock(b, { mode: 'move', dDay: 0, dMin: -900 }), fixed(0, 0, 540));
    // 늦게 옮기면 자정을 넘긴다(다음 날 끝) — 시작은 23:45 까지
    assert.deepEqual(movedBlock(b, { mode: 'move', dDay: 0, dMin: 2000 }), fixed(0, 1425, 1965));
  });

  it('일요일에서 더 가면 월요일로 돈다(자정 넘는 블록의 다음 날 조각을 끌 때)', () => {
    assert.equal(movedBlock(fixed(6, 1380, 1500), { mode: 'move', dDay: 1, dMin: 0 }).weekday, 0);
    assert.equal(movedBlock(fixed(0, 60, 120), { mode: 'move', dDay: -1, dMin: 0 }).weekday, 6);
  });

  it('늘리기 = 끝만, 15분 이상 · 시작 뒤 24시간까지', () => {
    const b = fixed(2, 540, 1080);
    assert.deepEqual(movedBlock(b, { mode: 'resize', dDay: 3, dMin: 30 }), fixed(2, 540, 1110));
    assert.equal(movedBlock(b, { mode: 'resize', dDay: 0, dMin: -9999 }).endMin, 555);
    assert.equal(movedBlock(b, { mode: 'resize', dDay: 0, dMin: 9999 }).endMin, 540 + 1440);
  });

  it('겹침 = 기본 생활 + 나머지 고정 일정(자기 자신은 빼고)', () => {
    const basic = basicBlocks(DEFAULT_BASIC);
    const list = [...WORK, fixed(1, 1140, 1200, '운동')];
    // 운동(화 19–20)을 화 18–19 로 — 근무 끝 18:00 이라 안 겹침, 저녁 19:00 식사는 고정 일정과 겹쳐도 되는 짝
    assert.equal(moveClash(basic, list, 5, fixed(1, 1080, 1140, '운동')), null);
    // 화 17–18 로 — 근무와 겹침
    assert.deepEqual(moveClash(basic, list, 5, fixed(1, 1020, 1080, '운동')), WORK[1]);
    // 잠(23:30~)과 겹침
    assert.equal(moveClash(basic, list, 5, fixed(1, 1380, 1440, '운동'))?.kind, 'sleep');
    // 자기 자리 그대로면 안 겹침
    assert.equal(moveClash(basic, list, 0, WORK[0]), null);
  });

  it('손잡이 = 끝나는 조각의 아래쪽만, 짧은 블록은 아래 절반', () => {
    const [p] = layoutPieces([], [fixed(0, 540, 1080)]);
    assert.equal(onGrip(p, 1075, 14), true);
    assert.equal(onGrip(p, 1060, 14), false);
    const [q] = layoutPieces([], [fixed(0, 540, 555)]);
    assert.equal(onGrip(q, 546, 14), false);
    assert.equal(onGrip(q, 550, 14), true);
    // 자정 넘는 블록: 첫 조각 아래(자정)는 손잡이 아님, 다음 날 조각 아래가 손잡이
    const [a, b] = layoutPieces([], [fixed(0, 1380, 1500)]);
    assert.equal(onGrip(a, 1439, 14), false);
    assert.equal(onGrip(b, 59, 14), true);
    // 기본 생활은 못 끈다
    const [sleep] = layoutPieces(basicBlocks(DEFAULT_BASIC), []).filter((x) => x.block.kind === 'sleep');
    assert.equal(onGrip(sleep, sleep.end - 1, 14), false);
  });
});
