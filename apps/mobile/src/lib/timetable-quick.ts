// 시간표 v3(#164) — 고정 일정을 쉽게 넣는 순수 계산. 요일 묶음 · 시각 칸 · 하루 통째 복사 · 최근에 넣은 것.
// 그리기는 app/(onboarding)/timetable.tsx. 테스트(node --test)가 읽게 상대 경로로만 가져온다.
import type { BlockInput } from './api.ts';
import { DAY, userFixed } from './timetable-draft.ts';

// 요일 묶음 칩 — 누르면 아래 7개가 그대로 켜지고, 7개를 직접 바꾸면 맞는 칩만 켜져 보인다
export const DAY_PRESETS: { key: string; label: string; days: number[] }[] = [
  { key: 'daily', label: '매일', days: [0, 1, 2, 3, 4, 5, 6] },
  { key: 'wd', label: '평일', days: [0, 1, 2, 3, 4] },
  { key: 'we', label: '주말', days: [5, 6] },
  { key: 'mwf', label: '월수금', days: [0, 2, 4] },
  { key: 'tt', label: '화목', days: [1, 3] },
];

export const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((d) => b.includes(d));
export const presetOf = (days: number[]) => DAY_PRESETS.find((p) => sameSet(p.days, days))?.key ?? null;

export const STEP = 10; // 시각 칸 = 10분(11-18 도연 — 수업 · 근무 9:50 같은 시각이 맞게, 15분 → 10분)
// 시작 칸: 0:00 ~ 23:50(until 이 있으면 그 앞까지 — 기록은 지금 앞, 이번 주만 다른 일정은 24:00 앞)
export const startSlots = (until = DAY) =>
  Array.from({ length: DAY / STEP }, (_, i) => i * STEP).filter((m) => m < until);
// 끝 칸: 시작 뒤 10분 칸 ~ maxLen 뒤(자정 넘으면 '다음 날'). 값은 시작 기준 끝 분(DAY 넘을 수 있음)
// 시작이 칸에 안 맞으면(기록 18:07) 다음 칸(18:10)부터. until 이 칸에 안 맞으면(지금 19:23) 그 값을 끝 칸으로 붙인다
export function endSlots(start: number, maxLen = 12 * 60, until = Infinity): number[] {
  const last = Math.min(start + maxLen, until);
  const out: number[] = [];
  for (let m = Math.floor(start / STEP) * STEP + STEP; m <= last; m += STEP) out.push(m);
  if (Number.isFinite(until) && until > start && until <= start + maxLen && out.at(-1) !== until) out.push(until);
  return out;
}

// 하루 통째 복사 — from 요일의 내 고정 일정을 to 요일들에 그대로. to 요일에 있던 내 고정 일정은 지우고 바꾼다(덮어쓰기).
// 출퇴근(commute)도 내 일정이라 같이 옮긴다. 기본 생활(잠 · 식사 · 준비 · 쉬기)은 fixed 배열에 없다.
export const mine = (b: BlockInput) => userFixed(b) || b.kind === 'commute';

// 이동 칸(출근 · 퇴근) — 기본은 고정 일정, '이동 중 틈으로 쓰기'를 켠 칸만 틈(kind commute)으로 센다(12-08 #209 도연 '출퇴근 일단 고정').
// 이름으로 본다 — 예전에 commute 로 넣은 칸은 이름이 달라도 스위치가 보이게 was 를 같이 받는다.
export const MOVE_NAMES = ['출근', '퇴근', '출퇴근'];
export const isMove = (name: string, was?: string) => was === 'commute' || MOVE_NAMES.includes(name.trim());
export const moveKind = (name: string, asGap: boolean, was?: string): 'fixed' | 'commute' =>
  asGap && isMove(name, was) ? 'commute' : 'fixed';
export function copyDay(fixed: BlockInput[], from: number, to: number[]): BlockInput[] {
  const targets = to.filter((d) => d !== from);
  const src = fixed.filter((b) => b.weekday === from && mine(b));
  const kept = fixed.filter((b) => !(targets.includes(b.weekday) && mine(b)));
  return [...kept, ...targets.flatMap((weekday) => src.map((b) => ({ ...b, weekday })))];
}
// 덮어쓰면 사라지는 일정 수(확인 문구용)
export const lostBy = (fixed: BlockInput[], from: number, to: number[]) =>
  fixed.filter((b) => b.weekday !== from && to.includes(b.weekday) && mine(b)).length;

// 최근에 넣은 것 — 이 기기에만 4개. 같은 이름·요일·시각이면 앞으로 올린다
export type Recent = { label: string; days: number[]; start: number; end: number; kind?: 'fixed' | 'commute' };
export const RECENT_MAX = 4;
export function pushRecent(list: Recent[], r: Recent): Recent[] {
  const key = (x: Recent) => `${x.label}|${[...x.days].sort().join('')}|${x.start}|${x.end}`;
  return [r, ...list.filter((x) => key(x) !== key(r))].slice(0, RECENT_MAX);
}
export function parseRecent(raw: string | null): Recent[] {
  try {
    const v: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(v)) return [];
    return v
      .filter(
        (x): x is Recent =>
          !!x &&
          typeof x.label === 'string' &&
          Array.isArray(x.days) &&
          typeof x.start === 'number' &&
          typeof x.end === 'number',
      )
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

// 이름을 안 쓰면 이 이름(넣기 시트 '안 써도 돼요')
export const DEFAULT_LABEL = '일정'; // 이름을 안 쓰면(11-18 도연 '고정 일정은 뭐야?' — 그냥 '일정')
