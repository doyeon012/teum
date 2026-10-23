/// <reference types="node" />
// node --test (의존성 없음, Node 24 가 타입을 지우고 돌린다 — 그래서 import 에 .ts 를 붙인다). 화면 테스트는 안 두고 순수 함수만(코드설계 4장).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { BlockInput, Timetable } from './api.ts';
import {
  basicBlocks,
  basicProblem,
  DEFAULT_BASIC,
  findOverlap,
  firstOverlap,
  span,
  splitTimetable,
} from './timetable-draft.ts';

const fixed = (weekday: number, startMin: number, endMin: number, label = '근무'): BlockInput => ({
  weekday,
  startMin,
  endMin,
  kind: 'fixed',
  label,
});
const asTimetable = (blocks: BlockInput[]): Timetable => ({
  id: 't',
  name: '평소',
  isDefault: true,
  createdAt: '2026-10-21T00:00:00Z',
  blocks: blocks.map((b, i) => ({ ...b, id: String(i) })),
});
const WORK = [0, 1, 2, 3, 4].map((d) => fixed(d, 540, 1080));

describe('basicBlocks — 기본 생활 펼치기', () => {
  it('7일 × (잠 · 준비 · 식사 3) + 쉬기 6개(평일·일) = 41개, 자정 넘는 잠은 1행(end 1860)', () => {
    const b = basicBlocks(DEFAULT_BASIC);
    assert.equal(b.length, 41);
    assert.deepEqual(
      b.filter((x) => x.kind === 'rest').map((x) => [x.weekday, x.startMin, x.endMin]),
      [
        [0, 1320, 1410],
        [1, 1320, 1410],
        [2, 1320, 1410],
        [3, 1320, 1410],
        [4, 1320, 1410],
        [6, 1080, 1410],
      ],
    );
    const sleep = b.filter((x) => x.kind === 'sleep');
    assert.equal(sleep.length, 7);
    assert.deepEqual([sleep[0].startMin, sleep[0].endMin], [1410, 1860]);
  });

  it('자정 뒤에 자면(01:00 → 08:00) 다음 날로 넘기지 않는다', () => {
    const sleep = basicBlocks({ ...DEFAULT_BASIC, sleepStart: 60, wake: 480 }).find((x) => x.kind === 'sleep')!;
    assert.deepEqual([sleep.startMin, sleep.endMin], [60, 480]);
  });

  it('기본값은 서로 겹치지 않는다', () => {
    assert.equal(firstOverlap(basicBlocks(DEFAULT_BASIC)), null);
  });
});

describe('splitTimetable — 다시 열 때 데이터가 사라지지 않는다', () => {
  it('저장한 그대로 다시 나뉜다 (기본 생활 + 근무)', () => {
    const { basic, fixed: rest } = splitTimetable(asTimetable([...basicBlocks(DEFAULT_BASIC), ...WORK]));
    assert.deepEqual(basic, DEFAULT_BASIC);
    assert.deepEqual(rest, WORK);
  });

  it("사용자가 '준비'라고 이름 붙인 10시 일정은 고정 일정에 남는다", () => {
    const mine = fixed(0, 600, 660, '준비');
    const { fixed: rest } = splitTimetable(asTimetable([...basicBlocks(DEFAULT_BASIC), mine]));
    assert.deepEqual(rest, [mine]);
  });

  it('요일마다 다른 식사(화요일 점심 12:30)도 버리지 않는다', () => {
    const blocks = basicBlocks(DEFAULT_BASIC).map((b) =>
      b.weekday === 1 && b.label === '점심' ? { ...b, startMin: 750, endMin: 810 } : b,
    );
    const { basic, fixed: rest } = splitTimetable(asTimetable(blocks));
    const again = [...basicBlocks(basic), ...rest];
    for (const b of blocks)
      assert.ok(
        again.some((x) => JSON.stringify(x) === JSON.stringify(b)),
        `잃어버림: ${JSON.stringify(b)}`,
      );
  });

  it('시간표가 없으면 기본값', () => {
    assert.deepEqual(splitTimetable(undefined), { basic: DEFAULT_BASIC, fixed: [] });
  });
});

describe('겹침 — 앱에서만 막는다', () => {
  it('일요일 밤 23:00–다음 날 01:00 은 월요일 00:30 과 겹친다 (주를 감는다)', () => {
    assert.notEqual(findOverlap([fixed(6, 1380, 1500)], [fixed(0, 30, 120, '야간')]), null);
  });

  it('끝과 시작이 맞닿으면 겹침이 아니다', () => {
    assert.equal(findOverlap([fixed(0, 1080, 1140, '교회')], WORK), null);
  });

  it('점심은 근무 안에 들어가도 된다 (식사 ↔ 사용자 고정 일정)', () => {
    assert.equal(firstOverlap([...basicBlocks(DEFAULT_BASIC), ...WORK]), null);
  });

  it('식사끼리는 막는다', () => {
    const b = { ...DEFAULT_BASIC, meals: [...DEFAULT_BASIC.meals, { label: '간식', start: 750, end: 800 }] };
    assert.notEqual(firstOverlap(basicBlocks(b)), null);
  });

  it('기상을 07:10 으로 옮기면 준비(07:10–07:40)가 아침(07:30)과 겹친다', () => {
    const pair = firstOverlap(basicBlocks({ ...DEFAULT_BASIC, wake: 430 }));
    assert.ok(pair);
    assert.deepEqual(pair!.map((x) => x.label).sort(), ['아침', '준비']);
  });

  it('기상을 09:00 으로 옮기면 준비가 근무와 겹친다', () => {
    assert.notEqual(firstOverlap([...basicBlocks({ ...DEFAULT_BASIC, wake: 540 }), ...WORK]), null);
  });
});

describe('basicProblem — 기본 생활 값 자체', () => {
  it('잠드는 시각 = 일어나는 시각', () => {
    assert.match(basicProblem({ ...DEFAULT_BASIC, sleepStart: 420, wake: 420 }) ?? '', /같아요/);
  });

  it('식사 끝이 시작보다 앞이거나 같으면', () => {
    const meals = DEFAULT_BASIC.meals.map((m) => (m.label === '점심' ? { ...m, end: 660 } : m));
    assert.match(basicProblem({ ...DEFAULT_BASIC, meals }) ?? '', /점심 끝 시각/);
  });

  it('기본값은 문제없음', () => {
    assert.equal(basicProblem(DEFAULT_BASIC), null);
  });
});

describe('표시', () => {
  it('자정 넘김은 "다음 날"', () => {
    assert.equal(span(1410, 1860), '23:30–다음 날 07:00');
    assert.equal(span(540, 1080), '09:00–18:00');
  });
});
