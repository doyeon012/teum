// 교대 근무 코드·근무표(#31) 표시용. 틈 계산은 서버(weeks/shifts.ts + gap.ts)만.
import { clock } from './timetable-draft.ts';

export type CodeDraft = {
  id?: string;
  code: string;
  workStartMin: number | null;
  workEndMin: number | null;
  sleepStartMin: number | null;
  sleepEndMin: number | null;
  sleepDayOffset: number;
};

// 처음 여는 사람에게 깔아 두는 기본(스토리보드 3번) — 사람마다 달라서 고친 뒤 저장
export const DEFAULT_CODES: CodeDraft[] = [
  {
    code: 'D',
    workStartMin: 7 * 60,
    workEndMin: 15 * 60 + 30,
    sleepStartMin: null,
    sleepEndMin: null,
    sleepDayOffset: 0,
  },
  {
    code: 'E',
    workStartMin: 15 * 60,
    workEndMin: 23 * 60 + 30,
    sleepStartMin: null,
    sleepEndMin: null,
    sleepDayOffset: 0,
  },
  {
    code: 'N',
    workStartMin: 23 * 60,
    workEndMin: 7 * 60 + 30,
    sleepStartMin: 8 * 60,
    sleepEndMin: 15 * 60,
    sleepDayOffset: 1,
  },
  { code: 'OFF', workStartMin: null, workEndMin: null, sleepStartMin: null, sleepEndMin: null, sleepDayOffset: 0 },
];

// '07:00–15:30' · '23:00–다음 날 07:30 · 잠 다음 날 08:00–15:00' · '쉬는 날'
export function codeSummary(c: CodeDraft): string {
  if (c.workStartMin === null || c.workEndMin === null) return '쉬는 날';
  const next = c.workEndMin <= c.workStartMin;
  const work = `${clock(c.workStartMin)}–${next ? '다음 날 ' : ''}${clock(c.workEndMin)}`;
  if (c.sleepStartMin === null || c.sleepEndMin === null) return work;
  return `${work} · 잠 ${c.sleepDayOffset ? '다음 날 ' : ''}${clock(c.sleepStartMin)}–${c.sleepEndMin === 1440 ? '24:00' : clock(c.sleepEndMin)}`;
}

// 근무표 칸을 누를 때마다 다음 코드로(D → E → N → OFF → 비움 → D …). ids 는 코드 순서
export function nextCode(ids: string[], cur: string | null): string | null {
  if (ids.length === 0) return null;
  if (cur === null) return ids[0];
  const i = ids.indexOf(cur);
  return i < 0 || i === ids.length - 1 ? null : ids[i + 1];
}
