// 기록 큐 규칙(API 3-1, 코드설계 2-2) — 저장소·네트워크를 모르는 순수 함수. lib/records.ts 가 불러 쓴다.
// 큐 합치기는 "아직 안 보낸 것"끼리만. 보냈는데 결과를 못 받은 것(sent)은 서버에 들어갔을 수 있어서 건드리지 않고
// 폰이 만든 ID(targetClientEventId)로 뒤에 따로 붙인다(#25 리뷰 11-02).

export type QueueOp = 'create' | 'update' | 'delete' | 'timer_stop';

export type QueueFields = {
  challengeId?: string;
  startedAt?: string;
  endedAt?: string;
  minutes?: number;
  qty?: number;
};

export type QueueItem = QueueFields & {
  op: QueueOp;
  clientEventId: string;
  recordId?: string;
  targetClientEventId?: string;
  baseRev?: number;
  source?: 'tap' | 'plus';
  sent?: boolean; // 보냈는데 결과를 못 받음
};

// 고칠 대상: 서버 기록(recordId) 또는 아직 서버 id 를 모르는 내 기록(만든 create 의 clientEventId)
export type Target = { recordId: string } | { clientEventId: string };

function mergeFields<T extends QueueFields>(base: T, f: QueueFields): T {
  const out = { ...base, ...stripUndefined(f) };
  // 시작은 startedAt 이나 minutes 하나로만(서버가 둘 다면 400)
  if (f.startedAt !== undefined) delete out.minutes;
  if (f.minutes !== undefined) delete out.startedAt;
  return out;
}

function stripUndefined(f: QueueFields): QueueFields {
  const out: QueueFields = {};
  for (const [k, v] of Object.entries(f)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
}

const pointsTo = (it: QueueItem, t: Target) =>
  'recordId' in t ? it.recordId === t.recordId : it.targetClientEventId === t.clientEventId;

export function enqueueCreate(q: QueueItem[], item: QueueItem): QueueItem[] {
  return [...q, item];
}

export function enqueueUpdate(
  q: QueueItem[],
  t: Target,
  baseRev: number,
  f: QueueFields,
  clientEventId: string,
): QueueItem[] {
  if ('clientEventId' in t) {
    const i = q.findIndex((it) => it.op === 'create' && it.clientEventId === t.clientEventId && !it.sent);
    if (i >= 0) return q.map((it, k) => (k === i ? mergeFields(it, f) : it)); // 아직 안 보낸 create 는 그 자체를 최종본으로
  }
  // 같은 대상의 안 보낸 update 가 있으면 하나로(처음 baseRev 유지 — 두 번째가 충돌로 사라지지 않게, 리뷰 11-02)
  const j = q.findIndex((it) => it.op === 'update' && !it.sent && pointsTo(it, t));
  if (j >= 0) return q.map((it, k) => (k === j ? mergeFields(it, f) : it));
  const target = 'recordId' in t ? { recordId: t.recordId } : { targetClientEventId: t.clientEventId };
  const item: QueueItem = { op: 'update', clientEventId, baseRev, ...target };
  return [...q, mergeFields(item, f)];
}

export function enqueueDelete(q: QueueItem[], t: Target, clientEventId: string): QueueItem[] {
  if ('clientEventId' in t) {
    const created = q.find((it) => it.op === 'create' && it.clientEventId === t.clientEventId);
    if (created && !created.sent) {
      // 안 보낸 create 를 지우면 아무것도 안 보낸다
      return q.filter((it) => it !== created && !(it.op === 'update' && !it.sent && pointsTo(it, t)));
    }
  }
  const rest = q.filter((it) => !(it.op === 'update' && !it.sent && pointsTo(it, t))); // 지울 거면 그 전 수정은 필요 없음
  const target = 'recordId' in t ? { recordId: t.recordId } : { targetClientEventId: t.clientEventId };
  return [...rest, { op: 'delete', clientEventId, ...target }];
}

export function markSent(q: QueueItem[], ids: Set<string>): QueueItem[] {
  return q.map((it) => (ids.has(it.clientEventId) ? { ...it, sent: true } : it));
}

// 서버에 닿지도 못하고 실패(오프라인)했으면 '보냄' 표시를 되돌린다 — 안 그러면 오프라인에선 합치기가 하나도 안 돈다(리뷰 11-02)
export function unmarkSent(q: QueueItem[], ids: Set<string>, wasSent: Set<string>): QueueItem[] {
  return q.map((it) => (ids.has(it.clientEventId) && !wasSent.has(it.clientEventId) ? { ...it, sent: false } : it));
}

// 뒤에서 온 conflict 가 사실은 내 수정이 이미 들어간 것인지(응답만 못 받고 다시 보낸 경우 — update 는 같은 ID 로 중복을 못 막아 늘 conflict).
// 보낸 칸이 서버본과 다 같으면 조용히 넘어가고, 다르면 '다른 기기에서 고친 내용으로 바뀌었어요'
export function sameAsSent(
  it: QueueItem,
  server: { challengeId: string; startedAt: string; endedAt: string; qty: number; minutes: number },
): boolean {
  const eqTime = (a: string | undefined, b: string) => a === undefined || Date.parse(a) === Date.parse(b);
  return (
    (it.challengeId === undefined || it.challengeId === server.challengeId) &&
    eqTime(it.endedAt, server.endedAt) &&
    eqTime(it.startedAt, server.startedAt) &&
    (it.minutes === undefined || it.minutes === server.minutes) &&
    (it.qty === undefined || it.qty === server.qty)
  );
}

// 결과가 온 항목은 상태와 상관없이 큐에서 뺀다(rejected 도 — 다시 보내도 같은 결과라서, API 3-1)
export function dropSettled(q: QueueItem[], settled: Set<string>): QueueItem[] {
  return q.filter((it) => !settled.has(it.clientEventId));
}

// 서버로 보낼 모양(내부 칸 sent 는 빼고)
export function toEvent(it: QueueItem): Omit<QueueItem, 'sent'> {
  const { sent: _sent, ...ev } = it;
  return ev;
}

// 진행률 바로 반영(근사, 코드설계 2-2): 올리기 전 create 를 카드 진행에 더한다. 고치기·지우기는 서버 결과를 기다린다.
export type ProgressCard = {
  id: string;
  measure: string;
  isHabit: boolean;
  progress: number;
  estimateMinutes: number;
  minSessionMinutes: number | null;
};

// inFlight = 지금 올라가는 중(서버 /today 에 이미 들어갔을 수 있어 두 번 세지 않게). 지우기가 붙은 create 도 뺀다(되돌린 기록)
export function withPending<C extends ProgressCard>(
  cards: C[],
  q: QueueItem[],
  inFlight: Set<string> = new Set(),
): C[] {
  const deleted = new Set(
    q.filter((it) => it.op === 'delete' && it.targetClientEventId).map((it) => it.targetClientEventId),
  );
  return cards.map((c) => {
    let add = 0;
    for (const it of q) {
      if (
        it.op !== 'create' ||
        it.challengeId !== c.id ||
        inFlight.has(it.clientEventId) ||
        deleted.has(it.clientEventId)
      )
        continue;
      const minutes =
        it.minutes ??
        (it.startedAt && it.endedAt ? (Date.parse(it.endedAt) - Date.parse(it.startedAt)) / 60_000 : c.estimateMinutes);
      if (c.measure === 'time' && !c.isHabit) add += minutes;
      else if (c.measure === 'count_min') add += minutes >= (c.minSessionMinutes ?? 0) ? (it.qty ?? 1) : 0;
      else add += it.qty ?? 1;
    }
    return add ? { ...c, progress: c.progress + Math.round(add) } : c;
  });
}

// 켜진 타이머를 큐에서 이미 끄거나 지웠으면(오프라인) 화면에선 꺼진 것으로(#124) — 서버 캐시의 timer 가 그대로라 계속 켜져 보이던 것
export function timerAfterQueue<T extends { id: string }>(timer: T | null, q: QueueItem[]): T | null {
  if (!timer) return null;
  return q.some((it) => (it.op === 'timer_stop' || it.op === 'delete') && it.recordId === timer.id) ? null : timer;
}

// ⏳ 에 보일 수: 올라가는 중인 것은 빼고(온라인에서 누를 때마다 깜빡이지 않게), 되돌린 create 와 그 delete 는 둘 다 뺀다
export function pendingCount(q: QueueItem[], inFlight: Set<string> = new Set()): number {
  const deleted = new Set(
    q.filter((it) => it.op === 'delete' && it.targetClientEventId).map((it) => it.targetClientEventId),
  );
  return q.filter(
    (it) =>
      !inFlight.has(it.clientEventId) &&
      !deleted.has(it.clientEventId) &&
      !(
        it.op === 'delete' &&
        it.targetClientEventId &&
        q.some((c) => c.op === 'create' && c.clientEventId === it.targetClientEventId)
      ),
  ).length;
}
