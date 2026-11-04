// 근무표 → 틈 계산 입력(#31) — 순수 함수. 교대 코드의 근무·근무 뒤 잠을 그 주의 '바빠요' 구간으로 바꿔 weeks/gap.ts 에 그대로 넣는다.
// 규칙: 근무 끝 ≤ 시작이면 다음 날 끝(자정에서 나눔). 근무 뒤 잠은 그날 + sleepDayOffset 날(N → 다음 날 08–15).
// 시간표의 잠·식사는 그대로 두고 겹치면 합침(계산이 겹침을 한 번만 셈) — 근무 중인 밤잠은 이미 바쁜 시간이라 결과가 같다.
// 지난 주 일요일 N 은 이번 주 월요일로 넘어오는 근무·잠이 있어서, 부르는 쪽이 그 날짜도 넘긴다. 그 주 밖(0~6 밖)은 버린다.
import type { GapException } from './gap.js';

export type ShiftDef = {
  workStartMin: number | null;
  workEndMin: number | null;
  sleepStartMin: number | null;
  sleepEndMin: number | null;
  sleepDayOffset: number;
};

const DAY = 1440;

export function shiftExceptions(entries: { date: string; code: ShiftDef }[], weekStart: string): GapException[] {
  const w0 = Date.parse(`${weekStart}T00:00:00Z`);
  const out: GapException[] = [];
  const push = (weekday: number, startMin: number, endMin: number) => {
    if (weekday >= 0 && weekday <= 6 && endMin > startMin) out.push({ weekday, startMin, endMin, removes: false });
  };
  for (const { date, code } of entries) {
    const d = Math.round((Date.parse(`${date}T00:00:00Z`) - w0) / 86_400_000);
    if (code.workStartMin !== null && code.workEndMin !== null) {
      if (code.workEndMin > code.workStartMin) push(d, code.workStartMin, code.workEndMin);
      else {
        push(d, code.workStartMin, DAY);
        push(d + 1, 0, code.workEndMin);
      }
    }
    if (code.sleepStartMin !== null && code.sleepEndMin !== null)
      push(d + code.sleepDayOffset, code.sleepStartMin, code.sleepEndMin);
  }
  return out;
}
