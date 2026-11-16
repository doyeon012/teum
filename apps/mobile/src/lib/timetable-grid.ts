// 3번 시간표 그리드의 칸 계산 — 좌표 ↔ 분, 드래그 범위, 블록을 요일 칸에 놓기. 그리기·제스처는 components/timetable-grid.tsx.
// 테스트(node --test)가 읽을 수 있게 다른 파일은 상대 경로로만 가져온다.
import type { BlockInput } from './api.ts';
import { ALL_DAYS, DAY, findOverlap, userFixed } from './timetable-draft.ts';

export const SLOT = 30; // 드래그 칸 = 30분 (시트에서 10분 단위로 고친다)
export const SLOTS = DAY / SLOT;
export const SNAP = 15; // 있는 블록 옮기기·늘리기 = 15분(#169) — 넣기 시트의 15분 칸과 같은 단위

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const slotAt = (y: number, slotHeight: number) => clamp(Math.floor(y / slotHeight), 0, SLOTS - 1);
export const dayAt = (x: number, colWidth: number) => clamp(Math.floor(x / colWidth), 0, ALL_DAYS.length - 1);

// 드래그 시작 칸 a 와 지금 칸 b → [시작, 끝) 분. 위로 끌어도 같다.
export function slotRange(a: number, b: number): { start: number; end: number } {
  return { start: Math.min(a, b) * SLOT, end: (Math.max(a, b) + 1) * SLOT };
}

// 처음 스크롤은 기상 30분 전 — 잠 띠 끝이 살짝 보이게(grill 10-21 Q12).
export const initialScrollMin = (wake: number) => clamp(wake - SLOT, 0, DAY);

// 블록이 어디서 왔는지 — 기본 생활은 기본 생활 시트, 고정 일정은 그 한 줄을 고치는 시트.
export type PieceRef = { source: 'basic' } | { source: 'fixed'; index: number };
// 요일 칸 하나에 그리는 조각. 자정 넘는 블록은 두 조각(다음 날 것은 cont), 일요일 밤은 월요일 칸으로.
export type Piece = {
  ref: PieceRef;
  block: BlockInput;
  day: number;
  start: number;
  end: number;
  tone: 'sleep' | 'basic' | 'fixed' | 'commute'; // commute = 틈이지만 적어 둔 것(옅은 파랑)
  side: boolean; // 근무 안에 든 식사 — 블록 오른쪽 좁은 띠
  cont: boolean;
};

const toneOf = (b: BlockInput): Piece['tone'] =>
  b.kind === 'sleep' ? 'sleep' : b.kind === 'commute' ? 'commute' : userFixed(b) ? 'fixed' : 'basic';

function split(block: BlockInput, ref: PieceRef): Piece[] {
  const base = { ref, block, tone: toneOf(block), side: false };
  const first: Piece = {
    ...base,
    day: block.weekday,
    start: block.startMin,
    end: Math.min(block.endMin, DAY),
    cont: false,
  };
  if (block.endMin <= DAY) return [first];
  return [first, { ...base, day: (block.weekday + 1) % 7, start: 0, end: block.endMin - DAY, cont: true }];
}

export function layoutPieces(basic: BlockInput[], fixed: BlockInput[]): Piece[] {
  const pieces = [
    ...basic.flatMap((b) => split(b, { source: 'basic' })),
    ...fixed.flatMap((b, index) => split(b, { source: 'fixed', index })),
  ];
  // 식사가 사용자 고정 일정과 겹치는 건 허용된 짝(timetable-draft mayOverlap) — 가리지 않게 옆으로 뺀다
  for (const p of pieces)
    if (p.block.kind === 'meal')
      p.side = pieces.some((q) => q.tone === 'fixed' && q.day === p.day && q.start < p.end && p.start < q.end);
  return pieces;
}

// 누른 자리의 조각. 오른쪽 띠 영역(right)이면 옆으로 뺀 식사가 먼저.
export function pieceAt(pieces: Piece[], day: number, min: number, right: boolean): Piece | null {
  const hit = pieces.filter((p) => p.day === day && p.start <= min && min < p.end);
  return (right && hit.find((p) => p.side)) || hit.find((p) => !p.side) || null;
}

// 고칠 때 '이미 있음'으로 잠글 요일 — 같은 이름·시각 블록이 있는 다른 요일(grill 10-21 Q13).
// 일정 시트가 넣을 블록 — 고른 요일마다 하나. 이미 같은 일정이 있는 요일(locked)엔 또 넣지 않지만,
// 고치는 그 요일(editDay)은 넣는다 — 빼면 고치기 · '다른 요일에도 넣기'를 누를 때 원래 블록이 사라졌다(11-16 도연 버그).
export function sheetBlocks(
  days: number[],
  locked: number[],
  editDay: number | null,
  b: Omit<BlockInput, 'weekday'>,
): BlockInput[] {
  return days.filter((d) => d === editDay || !locked.includes(d)).map((weekday) => ({ ...b, weekday }));
}

export function sameDays(fixed: BlockInput[], index: number): number[] {
  const b = fixed[index];
  return fixed
    .filter((o, i) => i !== index && o.label === b.label && o.startMin === b.startMin && o.endMin === b.endMin)
    .map((o) => o.weekday)
    .filter((d, i, all) => d !== b.weekday && all.indexOf(d) === i)
    .sort((x, y) => x - y);
}

// ── 있는 블록 끌기(#169) ── 내 고정 일정·출퇴근(fixed 배열의 한 줄 = 한 요일)만. 기본 생활은 기본 생활 시트로.
export type BlockDrag = { mode: 'move' | 'resize'; dDay: number; dMin: number };

// 끈 거리(px) → 15분 단위 분. 칸 높이는 30분.
export const snapDelta = (dy: number, slotHeight: number) => Math.round(((dy / slotHeight) * SLOT) / SNAP) * SNAP;

// 끈 만큼 옮긴·늘린 블록. 옮기기 = 길이 그대로, 요일은 돌고(일 → 월), 시작은 그날 안. 늘리기 = 끝만, 15분 이상 · 시작 뒤 24시간까지.
// 서버는 end ≤ 2880 — 자정 넘는 블록도 그 안에서.
export function movedBlock(b: BlockInput, d: BlockDrag): BlockInput {
  if (d.mode === 'resize')
    return { ...b, endMin: clamp(b.endMin + d.dMin, b.startMin + SNAP, Math.min(b.startMin + DAY, 2 * DAY)) };
  const len = b.endMin - b.startMin;
  const startMin = clamp(b.startMin + d.dMin, 0, Math.min(DAY - SNAP, 2 * DAY - len));
  return { ...b, weekday: (((b.weekday + d.dDay) % 7) + 7) % 7, startMin, endMin: startMin + len };
}

// 옮긴 자리가 나머지(기본 생활 + 다른 고정 일정)와 겹치면 그 상대. 넣기 시트와 같은 규칙(findOverlap).
export const moveClash = (basic: BlockInput[], fixed: BlockInput[], index: number, next: BlockInput) =>
  findOverlap([next], [...basic, ...fixed.filter((_, i) => i !== index)]);

// 끌 수 있는 조각 = 내 고정 일정·출퇴근. 손잡이는 블록이 끝나는 조각에만(자정 넘는 블록의 첫 조각 아래는 자정이지 끝이 아니다).
export const draggable = (p: Piece) => p.ref.source === 'fixed';
export const endsHere = (p: Piece) => p.cont || p.block.endMin <= DAY;
// 누른 분(min)이 손잡이 자리인지 — 조각 아래 zone 분, 짧은 블록은 아래 절반까지만(위 절반은 옮기기).
export const onGrip = (p: Piece, min: number, zone: number) =>
  draggable(p) && endsHere(p) && min >= p.end - Math.min(zone, (p.end - p.start) / 2);
