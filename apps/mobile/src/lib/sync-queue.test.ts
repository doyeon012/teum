/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  timerAfterQueue,
  dropSettled,
  enqueueCreate,
  enqueueDelete,
  enqueueUpdate,
  markSent,
  pendingCount,
  sameAsSent,
  toEvent,
  unmarkSent,
  withPending,
  type QueueItem,
} from './sync-queue.ts';

const create = (id: string, extra: Partial<QueueItem> = {}): QueueItem => ({
  op: 'create',
  clientEventId: id,
  challengeId: 'ch',
  endedAt: '2026-11-02T03:00:00.000Z',
  minutes: 15,
  ...extra,
});

describe('기록 큐 합치기', () => {
  it('안 보낸 create 를 고치면 create 자체를 최종본으로(시작은 startedAt·minutes 하나만)', () => {
    let q = enqueueCreate([], create('A'));
    q = enqueueUpdate(q, { clientEventId: 'A' }, 0, { startedAt: '2026-11-02T02:30:00.000Z' }, 'u1');
    assert.equal(q.length, 1);
    assert.equal(q[0]!.op, 'create');
    assert.equal(q[0]!.startedAt, '2026-11-02T02:30:00.000Z');
    assert.equal(q[0]!.minutes, undefined);
  });

  it('보냈는데 결과를 못 받은 create 를 고치면 targetClientEventId 로 update 를 따로', () => {
    let q = markSent(enqueueCreate([], create('A')), new Set(['A']));
    q = enqueueUpdate(q, { clientEventId: 'A' }, 0, { minutes: 20 }, 'u1');
    assert.equal(q.length, 2);
    assert.deepEqual(toEvent(q[1]!), {
      op: 'update',
      clientEventId: 'u1',
      baseRev: 0,
      targetClientEventId: 'A',
      minutes: 20,
    });
  });

  it('같은 서버 기록을 두 번 고치면 update 하나로 — 처음 baseRev 유지, 바꾼 칸은 최신', () => {
    let q = enqueueUpdate([], { recordId: 'R' }, 3, { minutes: 10 }, 'u1');
    q = enqueueUpdate(q, { recordId: 'R' }, 4, { minutes: 25, qty: 1 }, 'u2');
    assert.equal(q.length, 1);
    assert.deepEqual(toEvent(q[0]!), {
      op: 'update',
      clientEventId: 'u1',
      baseRev: 3,
      recordId: 'R',
      minutes: 25,
      qty: 1,
    });
  });

  it('보낸 update 뒤의 수정은 합치지 않는다(서버에 들어갔을 수 있음)', () => {
    let q = markSent(enqueueUpdate([], { recordId: 'R' }, 3, { minutes: 10 }, 'u1'), new Set(['u1']));
    q = enqueueUpdate(q, { recordId: 'R' }, 3, { minutes: 25 }, 'u2');
    assert.equal(q.length, 2);
  });

  it('안 보낸 create 를 지우면 아무것도 안 보냄(그 수정까지 같이 빠짐)', () => {
    let q = enqueueCreate([create('B')], create('A'));
    q = enqueueDelete(q, { clientEventId: 'A' }, 'd1');
    assert.deepEqual(
      q.map((x) => x.clientEventId),
      ['B'],
    );
  });

  it('보낸 create 를 지우면 targetClientEventId 로 delete, 서버 기록 지우기 전 안 보낸 수정은 버림', () => {
    let q = markSent(enqueueCreate([], create('A')), new Set(['A']));
    q = enqueueDelete(q, { clientEventId: 'A' }, 'd1');
    assert.deepEqual(toEvent(q[1]!), { op: 'delete', clientEventId: 'd1', targetClientEventId: 'A' });
    let r = enqueueUpdate([], { recordId: 'R' }, 1, { minutes: 5 }, 'u1');
    r = enqueueDelete(r, { recordId: 'R' }, 'd2');
    assert.deepEqual(
      r.map((x) => x.op),
      ['delete'],
    );
  });

  it('결과가 온 항목은 상태와 상관없이 뺀다', () => {
    const q = [create('A'), create('B'), create('C')];
    assert.deepEqual(
      dropSettled(q, new Set(['A', 'C'])).map((x) => x.clientEventId),
      ['B'],
    );
  });
});

describe('진행률 바로 반영(근사)', () => {
  const card = (over: object) => ({
    id: 'ch',
    measure: 'time',
    isHabit: false,
    progress: 30,
    estimateMinutes: 40,
    minSessionMinutes: null,
    ...over,
  });
  it('시간은 분, 방금 끝(분 없음)은 추정 길이', () => {
    const [c] = withPending([card({})], [create('A'), create('B', { minutes: undefined })]);
    assert.equal(c!.progress, 30 + 15 + 40);
  });
  it('횟수는 qty, 횟수+최소는 최소를 넘을 때만, 다른 챌린지는 안 셈', () => {
    assert.equal(withPending([card({ measure: 'count', progress: 1 })], [create('A', { qty: 2 })])[0]!.progress, 3);
    const gym = card({ measure: 'count_min', progress: 0, minSessionMinutes: 30 });
    assert.equal(withPending([gym], [create('A', { minutes: 20 }), create('B', { minutes: 45 })])[0]!.progress, 1);
    assert.equal(withPending([card({})], [create('A', { challengeId: 'other' })])[0]!.progress, 30);
  });
});

describe('리뷰 11-02 반영', () => {
  it('서버에 닿지 못한 실패면 보냄 표시를 되돌려 합치기가 된다(원래 보냄이던 건 그대로)', () => {
    let q = markSent([create('A'), create('B', { sent: true })], new Set(['A', 'B']));
    q = unmarkSent(q, new Set(['A', 'B']), new Set(['B']));
    assert.deepEqual(
      q.map((x) => !!x.sent),
      [false, true],
    );
    q = enqueueDelete(q, { clientEventId: 'A' }, 'd1');
    assert.deepEqual(
      q.map((x) => x.clientEventId),
      ['B'],
    );
  });

  it('진행 근사·⏳: 올라가는 중인 것과 되돌린 create(+그 delete)는 안 셈', () => {
    const card = {
      id: 'ch',
      measure: 'time',
      isHabit: false,
      progress: 0,
      estimateMinutes: 30,
      minSessionMinutes: null,
    };
    const q = [
      create('A', { sent: true }),
      { op: 'delete' as const, clientEventId: 'd1', targetClientEventId: 'A' },
      create('B'),
      create('C'),
    ];
    assert.equal(withPending([card], q, new Set(['C']))[0]!.progress, 15);
    assert.equal(pendingCount(q, new Set(['C'])), 1);
  });

  it('뒤에서 온 conflict 가 내 수정 그대로면(응답만 못 받음) 조용히', () => {
    const server = {
      challengeId: 'ch',
      startedAt: '2026-11-02T02:40:00.000Z',
      endedAt: '2026-11-02T03:00:00.000Z',
      qty: 1,
      minutes: 20,
    };
    assert.equal(sameAsSent({ op: 'update', clientEventId: 'u', recordId: 'R', minutes: 20 }, server), true);
    assert.equal(sameAsSent({ op: 'update', clientEventId: 'u', recordId: 'R', minutes: 25 }, server), false);
    assert.equal(
      sameAsSent({ op: 'update', clientEventId: 'u', recordId: 'R', endedAt: '2026-11-02T12:00:00+09:00' }, server),
      true,
    );
  });
});

describe('오프라인으로 끈 타이머(#124)', () => {
  it('큐에 그 타이머의 끄기·지우기가 있으면 꺼진 것으로', () => {
    const timer = { id: 'T', challengeId: 'c' };
    assert.equal(timerAfterQueue(timer, []), timer);
    assert.equal(timerAfterQueue(timer, [{ op: 'timer_stop', clientEventId: 'x', recordId: 'T' }]), null);
    assert.equal(timerAfterQueue(timer, [{ op: 'delete', clientEventId: 'y', recordId: 'T' }]), null);
    assert.equal(timerAfterQueue(timer, [{ op: 'timer_stop', clientEventId: 'z', recordId: 'OTHER' }]), timer);
    assert.equal(timerAfterQueue(null, []), null);
  });
});
