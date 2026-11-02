// 3번 시간표 화면의 편집용 모양. 틈 계산이 아니다(그건 서버 weeks/gap.ts) — 기본 생활 펼치기 · 겹침 검사 · 표시만.
import type { BlockInput, Timetable } from '@/lib/api';

export const DAY = 1440;
const WEEK = DAY * 7;
export const DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'];
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const PREP_MIN = 30; // 준비 = 일어난 직후 30분 (10-21 설계)
export const PREP_LABEL = '준비';

export type Meal = { label: string; start: number; end: number };
export const REST_LABEL = '쉬기';
export const OFF_LABEL = '쉬는 날';
// 쉬기 = 이 시각부터 잠들 때까지 틈에서 뺀다(깨어 있는 시간 전부를 틈으로 세면 너무 각박해서, 10-23).
// 쉬는 날 = 고른 요일의 낮 구간도 뺀다. 주말이 토·일이 아닌 사람도 있어 요일은 각자 고른다(#97, 11-02 도연 "주말 틈은 각자 알아서 선택").
// 둘 다 kind 'rest' 블록이라 서버 틈 계산(weeks/gap.ts)은 그대로.
// evening[요일] = 그날 쉬기 시작(null = 안 둠). 요일마다 시각이 달라도 된다 — 예전 시간표의 '평일 22:00 · 일 18:00'을 그대로 읽고 고칠 수 있게(리뷰 11-02).
export type Rest = { evening: (number | null)[]; offDays: number[]; offStart: number; offEnd: number };
// 잠 한 값을 7일에 복사. 식사·준비도 7일 같음(요일마다 다른 건 그리드에서 고정 일정으로).
export type BasicLife = { sleepStart: number; wake: number; meals: Meal[]; rest: Rest };

export const DEFAULT_BASIC: BasicLife = {
  sleepStart: 23 * 60 + 30,
  wake: 7 * 60,
  meals: [
    { label: '아침', start: 7 * 60 + 30, end: 8 * 60 },
    { label: '점심', start: 12 * 60, end: 13 * 60 },
    { label: '저녁', start: 19 * 60, end: 19 * 60 + 30 },
  ],
  rest: { evening: [1320, 1320, 1320, 1320, 1320, 1320, 1320], offDays: [5, 6], offStart: 13 * 60, offEnd: 18 * 60 },
};

// 끝 시각이 시작보다 앞(또는 같음)이면 다음 날. 서버는 1행으로 받는다(end ≤ 2880).
export const endAfter = (start: number, endClock: number) => (endClock > start ? endClock : endClock + DAY);

// 쉬기 끝 = 잠드는 시각. 자정 뒤에 자면(01:00) 다음 날 분으로. 잠드는 시각이 쉬기 시작보다 앞이면(21:00 취침, 22:00 쉬기) 블록 없음 — basicProblem 이 막는다.
function restBlock(weekday: number, b: BasicLife): BlockInput[] {
  const start = b.rest.evening[weekday] ?? null;
  if (start === null) return [];
  const end = b.sleepStart <= 12 * 60 ? b.sleepStart + DAY : b.sleepStart;
  return end > start ? [{ weekday, startMin: start, endMin: end, kind: 'rest', label: REST_LABEL }] : [];
}

function offBlock(weekday: number, b: BasicLife): BlockInput[] {
  const { offDays, offStart, offEnd } = b.rest;
  return offDays.includes(weekday) && offEnd > offStart
    ? [{ weekday, startMin: offStart, endMin: offEnd, kind: 'rest', label: OFF_LABEL }]
    : [];
}

export function basicBlocks(b: BasicLife): BlockInput[] {
  return ALL_DAYS.flatMap((weekday) => [
    ...restBlock(weekday, b),
    ...offBlock(weekday, b),
    { weekday, startMin: b.sleepStart, endMin: endAfter(b.sleepStart, b.wake), kind: 'sleep' as const, label: '잠' },
    { weekday, startMin: b.wake, endMin: b.wake + PREP_MIN, kind: 'fixed' as const, label: PREP_LABEL },
    // 식사는 하루 안에서만(끝 > 시작 — basicProblem 이 막는다)
    ...b.meals.map((m) => ({ weekday, startMin: m.start, endMin: m.end, kind: 'meal' as const, label: m.label })),
  ]);
}

// 기본 생활 값 자체의 문제.
export function basicProblem(b: BasicLife): string | null {
  if (b.sleepStart === b.wake) return '잠드는 시각과 일어나는 시각이 같아요';
  const bad = b.meals.find((m) => m.end <= m.start);
  if (bad) return `${bad.label} 끝 시각은 시작보다 뒤여야 해요`;
  const sleepEnd = b.sleepStart <= 12 * 60 ? b.sleepStart + DAY : b.sleepStart;
  if (b.rest.evening.some((r) => r !== null && r >= sleepEnd)) return '쉬기는 잠들기 전에 시작해야 해요';
  if (b.rest.offDays.length && b.rest.offEnd <= b.rest.offStart) return '쉬는 날 끝 시각은 시작보다 뒤여야 해요';
  return null;
}

// 저장된 시간표 → 기본 생활 + 나머지 고정 일정. 월요일 것을 기준으로 읽는다.
// 데이터가 조용히 사라지지 않게(리뷰 10-21): 다시 펼친 기본 생활과 똑같은 블록만 기본 생활로 보고, 나머지는 전부 고정 일정에 남긴다
// (사용자가 '준비'라고 이름 붙인 10시 일정, 요일마다 다른 식사 같은 것).
export function splitTimetable(t: Timetable | undefined): { basic: BasicLife; fixed: BlockInput[] } {
  if (!t) return { basic: DEFAULT_BASIC, fixed: [] };
  const mon = t.blocks.filter((b) => b.weekday === 0);
  const sleep = mon.find((b) => b.kind === 'sleep');
  const basic: BasicLife = {
    sleepStart: sleep?.startMin ?? DEFAULT_BASIC.sleepStart,
    wake: sleep ? sleep.endMin % DAY : DEFAULT_BASIC.wake,
    meals: mon.filter((b) => b.kind === 'meal').map((b) => ({ label: b.label, start: b.startMin, end: b.endMin })),
    rest: restOf(t.blocks),
  };
  const key = (b: BlockInput) => JSON.stringify([b.weekday, b.startMin, b.endMin, b.kind, b.label]);
  const expected = new Map<string, number>();
  for (const b of basicBlocks(basic)) expected.set(key(b), (expected.get(key(b)) ?? 0) + 1);
  const fixed: BlockInput[] = [];
  for (const { weekday, startMin, endMin, kind, label } of t.blocks) {
    const b = { weekday, startMin, endMin, kind, label };
    const left = expected.get(key(b)) ?? 0;
    if (left > 0) expected.set(key(b), left - 1);
    else fixed.push(b);
  }
  return { basic, fixed };
}

// 저장된 쉬기 블록 → 요일별 시작 시각. 예전 시간표(평일 22:00 · 일 18:00)도 그대로 읽힌다. 예전엔 쉬는 날이 없어 빈 목록.
// 다시 펼친 것과 다른 블록(손으로 넣은 쉬기 등)은 splitTimetable 이 고정 일정으로 남겨 버리지 않는다.
function restOf(blocks: BlockInput[]): Rest {
  const evening = ALL_DAYS.map(
    (d) => blocks.find((b) => b.kind === 'rest' && b.label === REST_LABEL && b.weekday === d)?.startMin ?? null,
  );
  const off = blocks.filter((b) => b.kind === 'rest' && b.label === OFF_LABEL);
  return {
    evening,
    offDays: [...new Set(off.map((b) => b.weekday))].sort((a, b) => a - b),
    offStart: off[0]?.startMin ?? DEFAULT_BASIC.rest.offStart,
    offEnd: off[0]?.endMin ?? DEFAULT_BASIC.rest.offEnd,
  };
}

// 틈 총량 표시: "26시간" · "26시간 30분" · "30분" (6번 화면도 같은 글자)
export function gapText(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h}시간` : '', m ? `${m}분` : ''].filter(Boolean).join(' ') || '0분';
}

// 고정 일정 이름으로 못 쓰는 것 — 기본 생활 이름과 헷갈리지 않게.
export const RESERVED_LABELS = [PREP_LABEL, '잠', REST_LABEL, OFF_LABEL];

// 한 주를 0~10080분 한 줄로 펴서 비교. 일요일 밤 → 월요일 새벽은 앞으로 감는다.
function ranges(b: BlockInput): [number, number][] {
  const s = b.weekday * DAY + b.startMin;
  const e = b.weekday * DAY + b.endMin;
  return e <= WEEK
    ? [[s, e]]
    : [
        [s, WEEK],
        [0, e - WEEK],
      ];
}

// 겹쳐도 되는 짝: 식사 ↔ 사용자 고정 일정·출퇴근(점심이 근무 안에, 아침을 출근길에 — 리뷰 10-23), 쉬기 ↔ 무엇이든(틈 계산이 한 번만 센다).
// 식사끼리 · 식사와 잠 · 준비는 막는다.
export const userFixed = (b: BlockInput) => b.kind === 'fixed' && b.label !== PREP_LABEL;
const mealMay = (b: BlockInput) => userFixed(b) || b.kind === 'commute';
const mayOverlap = (a: BlockInput, b: BlockInput) =>
  a.kind === 'rest' || b.kind === 'rest' || (a.kind === 'meal' && mealMay(b)) || (b.kind === 'meal' && mealMay(a));
const hits = (a: BlockInput, b: BlockInput) =>
  ranges(a).some(([s1, e1]) => ranges(b).some(([s2, e2]) => s1 < e2 && s2 < e1));

// 겹침은 앱에서만 막는다(10-21). 넣으려는 블록이 나머지와 겹치면 그 상대를 돌려준다.
export function findOverlap(candidates: BlockInput[], others: BlockInput[]): BlockInput | null {
  for (const a of candidates) for (const o of others) if (!mayOverlap(a, o) && hits(a, o)) return o;
  return null;
}

// 시간표 전체에서 처음 겹치는 짝 — 기본 생활을 바꿀 때 · 저장 직전.
export function firstOverlap(blocks: BlockInput[]): [BlockInput, BlockInput] | null {
  for (let i = 0; i < blocks.length; i++)
    for (let j = i + 1; j < blocks.length; j++)
      if (!mayOverlap(blocks[i], blocks[j]) && hits(blocks[i], blocks[j])) return [blocks[i], blocks[j]];
  return null;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (min: number) => `${pad(Math.floor((min % DAY) / 60))}:${pad(min % 60)}`;
export const span = (start: number, end: number) => `${clock(start)}–${end > DAY ? '다음 날 ' : ''}${clock(end)}`;

export const blockText = (b: BlockInput) => `${DAY_NAMES[b.weekday]} ${b.label} ${span(b.startMin, b.endMin)}`;
