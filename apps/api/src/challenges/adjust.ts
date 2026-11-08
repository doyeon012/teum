// 목표 조정 제안(#33, 화면 11) — 순수 함수. DB 를 모른다. 부르는 곳은 GET /today(records) 하나.
// 언제 묻나(기획노트 '목표 조정'):
//   A. 이번 주만 다른 일정으로 틈이 줄었을 때 — 기준 틈(마지막 조정 때 틈, 없으면 예외 없는 틈)보다 지금 틈이 작음
//   B. 목요일부터, 남은 목표(분)가 이번 주 남은 틈보다 클 때
// 조정안: 남은 진행에 줄어든 비율(A: 지금 틈/기준 틈, B: 남은 틈/남은 목표, 둘 다면 작은 쪽)을 곱한다.
//   시간 = 10분 단위 반올림, 횟수+최소 = 횟수 반올림(내림이면 10분 목표가 0 이 돼서), 횟수만·습관 = 그대로(틈을 안 써서). 이미 한 만큼 아래로는 안 줄임.
// 안 묻는 때(쉬는 주·'그대로'를 고른 주·확정된 주)는 부르는 쪽이 거른다.
// 여기서도 안 묻는 때(11-08 #133): 일요일(회고가 맡음) · 줄이는 목표가 전부 '남은 0분'("3시간 → 0분"만 늘어선 시트는 할 게 없음).
import type { Measure } from './challenge.entity.js';

export type AdjustInput = {
  challengeId: string;
  name: string;
  measure: Measure;
  isHabit: boolean;
  isGroup: boolean;
  target: number; // 분 또는 회
  minSessionMinutes: number | null;
  progress: number; // 분 또는 회(review/aggregate.ts progressOf)
};

export type AdjustItem = {
  challengeId: string;
  name: string;
  measure: Measure;
  isGroup: boolean;
  minSessionMinutes: number | null;
  progress: number;
  from: number;
  to: number; // from 과 같으면 '그대로'
  remainFromMinutes: number; // 지금 목표로 남은 분 — 앱은 켜고 끌 때 이 둘을 더하기만
  remainToMinutes: number;
};

export type Adjustment = {
  reason: 'gap_cut' | 'behind';
  cutMinutes: number; // gap_cut 일 때 줄어든 틈(분), behind 면 0
  label: string | null; // gap_cut 일 때 바빠요 이름(첫 번째)
  moreLabels: boolean; // 이름이 둘 이상
  gapMinutes: number; // 지금 그 주 틈
  futureGapMinutes: number; // 지금부터 일요일 끝까지 남은 틈
  items: AdjustItem[];
};

export type AdjustContext = {
  gapMinutes: number; // 지금 그 주 틈(예외 반영)
  plainGapMinutes: number; // 예외 없는 그 주 틈
  lastGapAtAdjust: number | null; // 이번 주에 조정했으면 그때 틈(가장 작은 것)
  futureGapMinutes: number;
  weekday: number; // 0=월
  busyLabels: string[]; // 그 주 바빠요(removes=false) 이름, 날짜 순
};

const THURSDAY = 3;
const SUNDAY = 6;

// 그 목표로 남은 진행을 분으로(틈과 견줄 수 있게). 횟수만·습관은 0.
export function remainMinutes(measure: Measure, isHabit: boolean, minSessionMinutes: number | null, target: number, progress: number): number {
  if (isHabit) return 0;
  if (measure === 'time') return Math.max(0, target - progress);
  if (measure === 'count_min') return Math.max(0, target - progress) * (minSessionMinutes ?? 0);
  return 0;
}

export function proposeAdjustment(inputs: AdjustInput[], ctx: AdjustContext): Adjustment | null {
  if (ctx.weekday === SUNDAY) return null;
  const list = inputs.filter((x) => x.target > 0);
  const remains = list.map((x) => remainMinutes(x.measure, x.isHabit, x.minSessionMinutes, x.target, x.progress));
  const demand = remains.reduce((a, b) => a + b, 0);
  if (demand === 0) return null;

  const ref = ctx.lastGapAtAdjust ?? ctx.plainGapMinutes;
  const ratioA = ref > 0 && ctx.gapMinutes < ref ? ctx.gapMinutes / ref : 1;
  const ratioB = ctx.weekday >= THURSDAY && demand > ctx.futureGapMinutes ? ctx.futureGapMinutes / demand : 1;
  const ratio = Math.min(ratioA, ratioB);
  if (ratio >= 1) return null;

  const items: AdjustItem[] = list.map((x, i) => {
    const rem = x.measure === 'time' && !x.isHabit ? remains[i] : x.measure === 'count_min' && !x.isHabit ? Math.max(0, x.target - x.progress) : 0;
    let to = x.target;
    if (rem > 0) {
      const kept = x.measure === 'time' ? Math.round((rem * ratio) / 10) * 10 : Math.round(rem * ratio);
      to = Math.min(x.target, Math.max(x.progress, 0) + kept);
    }
    return {
      challengeId: x.challengeId,
      name: x.name,
      measure: x.measure,
      isGroup: x.isGroup,
      minSessionMinutes: x.minSessionMinutes,
      progress: x.progress,
      from: x.target,
      to,
      remainFromMinutes: remains[i],
      remainToMinutes: remainMinutes(x.measure, x.isHabit, x.minSessionMinutes, to, x.progress),
    };
  });
  const cutItems = items.filter((x) => x.to < x.from);
  if (!cutItems.length) return null;
  if (cutItems.every((x) => x.remainToMinutes === 0)) return null; // 전부 '남은 0분'이면 묻지 않음

  const cut = ratioA <= ratioB;
  return {
    reason: cut ? 'gap_cut' : 'behind',
    cutMinutes: cut ? ref - ctx.gapMinutes : 0,
    label: cut ? (ctx.busyLabels[0] ?? null) : null,
    moreLabels: cut && new Set(ctx.busyLabels).size > 1,
    gapMinutes: ctx.gapMinutes,
    futureGapMinutes: ctx.futureGapMinutes,
    items,
  };
}
