// 3번 시간표 화면의 편집용 모양. 틈 계산이 아니다(그건 서버 weeks/gap.ts) — 기본 생활 펼치기 · 겹침 검사 · 표시만.
import type { BlockInput, Timetable } from '@/lib/api';

export const DAY = 1440;
const WEEK = DAY * 7;
export const DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'];
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const PREP_MIN = 30; // 준비 = 일어난 직후 30분 (10-21 설계)
export const PREP_LABEL = '준비';

export type Meal = { label: string; start: number; end: number };
// 잠 한 값을 7일에 복사. 식사·준비도 7일 같음(요일마다 다르면 그리드에서 — 다음 단계).
export type BasicLife = { sleepStart: number; wake: number; meals: Meal[] };

export const DEFAULT_BASIC: BasicLife = {
  sleepStart: 23 * 60 + 30,
  wake: 7 * 60,
  meals: [
    { label: '아침', start: 7 * 60 + 30, end: 8 * 60 },
    { label: '점심', start: 12 * 60, end: 13 * 60 },
    { label: '저녁', start: 19 * 60, end: 19 * 60 + 30 },
  ],
};

// 끝 시각이 시작보다 앞(또는 같음)이면 다음 날. 서버는 1행으로 받는다(end ≤ 2880).
export const endAfter = (start: number, endClock: number) => (endClock > start ? endClock : endClock + DAY);

export function basicBlocks(b: BasicLife): BlockInput[] {
  return ALL_DAYS.flatMap((weekday) => [
    { weekday, startMin: b.sleepStart, endMin: endAfter(b.sleepStart, b.wake), kind: 'sleep' as const, label: '잠' },
    { weekday, startMin: b.wake, endMin: b.wake + PREP_MIN, kind: 'fixed' as const, label: PREP_LABEL },
    ...b.meals.map((m) => ({
      weekday,
      startMin: m.start,
      endMin: endAfter(m.start, m.end),
      kind: 'meal' as const,
      label: m.label,
    })),
  ]);
}

const isBasic = (b: BlockInput) => b.kind !== 'fixed' || b.label === PREP_LABEL;

// 저장된 시간표 → 기본 생활 + 나머지 고정 일정. 월요일 것을 기준으로 읽는다.
export function splitTimetable(t: Timetable | undefined): { basic: BasicLife; fixed: BlockInput[] } {
  if (!t) return { basic: DEFAULT_BASIC, fixed: [] };
  const mon = t.blocks.filter((b) => b.weekday === 0);
  const sleep = mon.find((b) => b.kind === 'sleep');
  const meals = mon
    .filter((b) => b.kind === 'meal')
    .map((b) => ({ label: b.label, start: b.startMin, end: b.endMin % DAY }));
  return {
    basic: {
      sleepStart: sleep?.startMin ?? DEFAULT_BASIC.sleepStart,
      wake: sleep ? sleep.endMin % DAY : DEFAULT_BASIC.wake,
      meals,
    },
    fixed: t.blocks
      .filter((b) => !isBasic(b))
      .map(({ weekday, startMin, endMin, kind, label }) => ({ weekday, startMin, endMin, kind, label })),
  };
}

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

// 겹침은 앱에서만 막는다(10-21). 식사는 근무 안에 들어가는 게 보통이라 검사에서 뺀다.
export function findOverlap(candidates: BlockInput[], others: BlockInput[]): BlockInput | null {
  const pool = others.filter((o) => o.kind !== 'meal');
  for (const a of candidates) {
    for (const o of pool) {
      if (ranges(a).some(([s1, e1]) => ranges(o).some(([s2, e2]) => s1 < e2 && s2 < e1))) return o;
    }
  }
  return null;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (min: number) => `${pad(Math.floor((min % DAY) / 60))}:${pad(min % 60)}`;
export const span = (start: number, end: number) => `${clock(start)}–${end > DAY ? '다음 날 ' : ''}${clock(end)}`;

// 같은 이름·시각을 요일만 다르게 넣은 것들을 한 줄로 (목록 표시용 — 그리드가 생기면 그리드가 주 화면).
export type Group = { key: string; label: string; startMin: number; endMin: number; days: number[] };
export function groupFixed(blocks: BlockInput[]): Group[] {
  const map = new Map<string, Group>();
  for (const b of blocks) {
    const key = `${b.label}|${b.startMin}|${b.endMin}`;
    const g = map.get(key) ?? { key, label: b.label, startMin: b.startMin, endMin: b.endMin, days: [] };
    g.days.push(b.weekday);
    map.set(key, g);
  }
  return [...map.values()]
    .map((g) => ({ ...g, days: g.days.sort((a, b) => a - b) }))
    .sort((a, b) => a.days[0] - b.days[0] || a.startMin - b.startMin);
}

export const daysText = (days: number[]) =>
  days.length === 7 ? '매일' : days.join() === '0,1,2,3,4' ? '월–금' : days.map((d) => DAY_NAMES[d]).join(' ');
