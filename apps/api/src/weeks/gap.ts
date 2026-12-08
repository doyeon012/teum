// 틈의 유일한 정의(코드설계 2-3). DB 를 모르는 순수 함수 — 미리보기 API · 주 행 만들기 · 확정 크론이 전부 이걸 부른다.
// 규칙(10-23 grill): 일주일 − (잠 ∪ 쉬기 ∪ 고정 ∪ 식사). 겹치면 한 번만. meals_as_gap 이면 식사는 틈, commute 블록은 틈(출근 · 퇴근 칸은 기본이 fixed — 앱에서 '이동 중 틈으로 쓰기'를 켠 칸만 commute, 12-08 #209).
// 쉬기(rest)는 사용자가 적는 "안 채우는 시간" — 깨어 있는 시간 전부를 틈으로 세면 너무 각박해서(10-23 도연).
// 짧은 틈도 총량에 넣고(계산식과 숫자가 맞게), 화면 목록은 30분 이상만. 자정에서 잘라 날짜별로 센다.
// 이번 주만 다른 일정(week_exceptions, #30 11-02)은 exceptions 로 받는다 — 비어요는 시간표의 고정 일정(근무·수업)에서만 빼고
// (잠·식사·쉬기는 그대로 — 휴가라고 쉬기가 틈이 되면 숫자가 부풀어서, 리뷰 11-02), 바빠요는 그 뒤에 더한다(같은 날 휴가+여행이면 여행이 남게). 근무표는 ④.
import type { BlockKind } from '../timetables/timetable-block.entity.js';

const DAY = 1440;
const WEEK = DAY * 7;
const EVENING = 17 * 60; // 평일 이 시각부터 '저녁'
export const LIST_MIN = 30; // 목록에 보일 최소 길이(분)

export type GapBlock = { weekday: number; startMin: number; endMin: number; kind: BlockKind; label: string };
// 그 주 하루 안의 예외(0 ≤ start < end ≤ 1440). removes=true 면 '비어요'(휴가로 근무 빠짐), false 면 '바빠요'(야근·여행)
export type GapException = { weekday: number; startMin: number; endMin: number; removes: boolean };
// '점심 후'는 뺐다 — 점심 먹고 회사에 있는 시간은 틈이 아니라서(근무를 09–18 한 덩어리로 넣으면 안 생긴다, 10-23).
export type Bundle = 'commute' | 'evening' | 'weekend' | 'other';
export const BUNDLES: readonly Bundle[] = ['commute', 'evening', 'weekend', 'other'];
export type GapPiece = { weekday: number; startMin: number; endMin: number; bundle: Bundle };
export type GapResult = {
  gapMinutes: number;
  awakeMinutes: number; // 일주일 − 잠
  fixedMinutes: number; // 깨어 있는 시간 중 바쁜 시간 — 고정·식사·쉬기 (awake − fixed = gap)
  days: number[]; // 월…일 틈(분)
  pieces: GapPiece[]; // 30분 이상만, 요일·시각 순
  bundles: Record<Bundle, number>; // 묶음별 합(분) — 짧은 틈 포함, 합 = gapMinutes
};

type Span = [number, number]; // 주 선 위 [시작, 끝) 분, 0 = 월 00:00

// 블록 하나를 주 선 위로. 일요일 밤처럼 주 끝을 넘으면 월요일 새벽으로 감는다.
function spans(b: GapBlock): Span[] {
  const s = b.weekday * DAY + b.startMin;
  const e = b.weekday * DAY + b.endMin;
  return e <= WEEK
    ? [[s, e]]
    : [
        [s, WEEK],
        [0, e - WEEK],
      ];
}

// 겹치거나 맞닿은 구간을 합친다.
function merge(list: Span[]): Span[] {
  const sorted = [...list].sort((a, b) => a[0] - b[0]);
  const out: Span[] = [];
  for (const [s, e] of sorted) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}

const total = (list: Span[]) => list.reduce((n, [s, e]) => n + e - s, 0);

// [0, WEEK) 에서 list 를 뺀 나머지.
function complement(list: Span[]): Span[] {
  const out: Span[] = [];
  let at = 0;
  for (const [s, e] of merge(list)) {
    if (s > at) out.push([at, s]);
    at = Math.max(at, e);
  }
  if (at < WEEK) out.push([at, WEEK]);
  return out;
}

// list 에서 minus 를 뺀다(둘 다 합쳐진 구간).
function subtract(list: Span[], minus: Span[]): Span[] {
  const out: Span[] = [];
  for (const [s, e] of list) {
    let at = s;
    for (const [ms, me] of minus) {
      if (me <= at || ms >= e) continue;
      if (ms > at) out.push([at, ms]);
      at = Math.max(at, me);
    }
    if (at < e) out.push([at, e]);
  }
  return out;
}

// 구간을 cuts 지점에서 자른다.
function cut(list: Span[], cuts: number[]): Span[] {
  return list.flatMap(([s, e]) => {
    const points = [s, ...[...new Set(cuts.filter((c) => c > s && c < e))].sort((a, b) => a - b), e];
    return points.slice(1).map((p, i): Span => [points[i], p]);
  });
}

export function computeGap(blocks: GapBlock[], mealsAsGap: boolean, exceptions: GapException[] = []): GapResult {
  const busyKind = (k: BlockKind) => k === 'rest' || k === 'fixed' || (k === 'meal' && !mealsAsGap);
  const sleep = merge(blocks.filter((b) => b.kind === 'sleep').flatMap(spans));
  const exSpan = (x: GapException): Span => [x.weekday * DAY + x.startMin, x.weekday * DAY + x.endMin];
  const fixed = merge(blocks.filter((b) => b.kind === 'fixed').flatMap(spans));
  const otherBusy = blocks.filter((b) => b.kind !== 'fixed' && b.kind !== 'sleep' && busyKind(b.kind)).flatMap(spans);
  const freed = subtract(fixed, merge(exceptions.filter((x) => x.removes).map(exSpan)));
  const busy = merge([...freed, ...otherBusy, ...exceptions.filter((x) => !x.removes).map(exSpan), ...sleep]);
  const commute = merge(blocks.filter((b) => b.kind === 'commute').flatMap(spans));
  // 자정 · 평일 17시 · 출퇴근 경계에서 자른 틈 조각마다 묶음을 붙인다.
  const cuts = [
    ...Array.from({ length: 7 }, (_, d) => d * DAY),
    ...Array.from({ length: 5 }, (_, d) => d * DAY + EVENING),
    ...commute.flat(),
  ];
  const parts = cut(complement(busy), cuts).map(([s, e]) => {
    const weekday = Math.floor(s / DAY);
    const startMin = s - weekday * DAY;
    const bundle: Bundle = commute.some(([cs, ce]) => cs <= s && e <= ce)
      ? 'commute'
      : weekday >= 5
        ? 'weekend'
        : startMin >= EVENING
          ? 'evening'
          : 'other';
    return { weekday, startMin, endMin: e - weekday * DAY, bundle };
  });

  const days = Array.from({ length: 7 }, () => 0);
  const bundles = Object.fromEntries(BUNDLES.map((k) => [k, 0])) as Record<Bundle, number>;
  for (const p of parts) {
    days[p.weekday] += p.endMin - p.startMin;
    bundles[p.bundle] += p.endMin - p.startMin;
  }
  const gapMinutes = WEEK - total(busy);
  const awakeMinutes = WEEK - total(sleep);
  return {
    gapMinutes,
    awakeMinutes,
    fixedMinutes: awakeMinutes - gapMinutes,
    days,
    pieces: joinPieces(parts).filter((p) => p.endMin - p.startMin >= LIST_MIN),
    bundles,
  };
}

// 목록용: 같은 날 같은 묶음으로 맞닿은 조각은 하나로 (출퇴근 경계 등에서 잘린 것).
function joinPieces(parts: GapPiece[]): GapPiece[] {
  const out: GapPiece[] = [];
  for (const p of parts) {
    const last = out[out.length - 1];
    if (last && last.weekday === p.weekday && last.bundle === p.bundle && last.endMin === p.startMin)
      last.endMin = p.endMin;
    else out.push({ ...p });
  }
  return out;
}
