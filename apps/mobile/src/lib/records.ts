// 기록 쓰기는 이 파일 한 곳으로(코드설계 2-2). 온라인이어도 늘 큐에 넣고 바로 POST /records/sync — "지금 온라인인가" 분기 없음(#25, 11-02).
// 예외: 타이머 시작은 서버가 '한 사람당 하나'를 지켜야 해서 POST /timer 직접. 큐 규칙은 lib/sync-queue.ts(순수 함수).
import { AppState, Platform } from 'react-native';

import type { components } from '@/api/schema';
import { ApiError, call } from '@/lib/api';
import { qGet, qSet } from '@/lib/queue-store';
import { loadToken } from '@/lib/session-store';
import {
  dropSettled,
  enqueueCreate,
  enqueueDelete,
  enqueueUpdate,
  markSent,
  pendingCount,
  sameAsSent,
  toEvent,
  unmarkSent,
  timerAfterQueue,
  withPending,
  type QueueFields,
  type QueueItem,
  type Target,
} from '@/lib/sync-queue';
import { clockOffset } from '@/lib/timer';

type TodayBody = components['schemas']['TodayDto'];
// offsetMs = 받은 순간 서버 시각 − 폰 시각(타이머 경과를 서버 기준으로, lib/timer.ts), fetchedAt = 받은 순간 폰 시각
// offline = 서버에 못 닿아 마지막으로 받은 화면을 보여 주는 중, pending = 올리기 전 기록 수
export type Today = TodayBody & { offsetMs: number; fetchedAt: number; offline: boolean; pending: number };
export type Timer = components['schemas']['TimerDto'];
type StartTimerResult = components['schemas']['StartTimerResultDto'];
export type TodayChallenge = components['schemas']['TodayChallengeDto'];
export type RecordResult = components['schemas']['RecordResultDto'];
export type RecordItem = components['schemas']['RecordItemDto'];
export type RecordList = components['schemas']['RecordListDto'];
type UpdateRecord = components['schemas']['UpdateRecordDto'];
type CreateRecord = components['schemas']['CreateRecordDto'];
type SyncResult = components['schemas']['SyncResultDto'];
type SyncResponse = components['schemas']['SyncResponseDto'];

// 쓰기 결과: 서버까지 갔으면 saved, 못 갔으면 queued(큐에 남아 연결되면 올라감). 거절·충돌은 ApiError 로 던진다(화면 흐름은 전과 같게).
export type WriteOutcome = { kind: 'saved'; result: RecordResult } | { kind: 'queued'; clientEventId: string };

const QUEUE_KEY = 'teum.queue'; // + '.<sub>' — 사람마다 따로(계정을 바꿔도 앞사람 큐가 덮이지 않게, 리뷰 11-02)
const TODAY_KEY = 'teum.today';
const WAIT_MS = 8_000; // 이만큼 안에 결과가 안 오면 '연결되면 올릴게요'(Render 가 깨는 1분을 기다리지 않게)
const REQUEST_MS = 20_000;
const BATCH = 100;

// ── 큐 보관: 주인(토큰의 sub)과 같이 둔다. 다른 계정으로 들어오면 남의 큐를 올리지 않게
type Stored = { owner: string; items: QueueItem[] };

function ownerNow(): string | null {
  const t = loadToken();
  if (!t) return null;
  try {
    const part = t.split('.')[1] ?? '';
    const json = globalThis.atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    return (JSON.parse(json) as { sub?: string }).sub ?? null;
  } catch {
    return null;
  }
}

function readQueue(owner: string | null): QueueItem[] {
  if (!owner) return [];
  try {
    const s = JSON.parse(qGet(`${QUEUE_KEY}.${owner}`) ?? 'null') as Stored | null;
    return s && owner && s.owner === owner ? s.items : [];
  } catch {
    return [];
  }
}

const listeners = new Set<() => void>();
let rejectedNotice: { count: number; message: string } | null = null;
let memQueue: { owner: string | null; items: QueueItem[] } | null = null;

function queue(): QueueItem[] {
  const owner = ownerNow();
  if (!memQueue || memQueue.owner !== owner) memQueue = { owner, items: readQueue(owner) };
  return memQueue.items;
}

function writeQueue(items: QueueItem[]): void {
  const owner = ownerNow();
  if (owner) qSet(`${QUEUE_KEY}.${owner}`, JSON.stringify({ owner, items } satisfies Stored));
  memQueue = { owner, items };
  listeners.forEach((l) => l());
}

// 화면이 큐 크기·거절 알림을 다시 그리게
// 로그아웃 — 마지막 /today 캐시를 지운다(공용 PC 에 그날 기록이 남지 않게, #90). 안 보낸 큐는 주인별이라 남겨 다음 로그인 때 보냄
export function forgetToday(): void {
  qSet(TODAY_KEY, 'null');
}

export function subscribeQueue(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function pendingRecords(): number {
  return pendingCount(queue(), inFlight);
}

// 뒤에서 올리다 거절된 기록(누를 때 기다린 결과가 아니라) — 한 번 꺼내면 비움
export function takeRejectedNotice(): { count: number; message: string } | null {
  const n = rejectedNotice;
  rejectedNotice = null;
  return n;
}

// ── 올리기: 한 번에 하나만(single-flight). 100건씩, 실패하면 큐 그대로 두고 다음 기회에
const waiters = new Map<string, (r: SyncResult | null) => void>();
let flushing: Promise<void> | null = null;
const inFlight = new Set<string>(); // 지금 올라가는 중인 항목

export function flush(): Promise<void> {
  if (!flushing) flushing = flushLoop().finally(() => (flushing = null));
  return flushing;
}

async function flushLoop(): Promise<void> {
  while (queue().length && ownerNow()) {
    const batch = queue().slice(0, BATCH);
    const ids = new Set(batch.map((x) => x.clientEventId));
    const wasSent = new Set(batch.filter((x) => x.sent).map((x) => x.clientEventId));
    ids.forEach((id) => inFlight.add(id));
    writeQueue(markSent(queue(), ids)); // 보내기 전에 표시 — 응답을 못 받으면 서버에 들어갔을 수 있어 합치지 않게
    let res: SyncResponse;
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), REQUEST_MS);
      try {
        res = await call<SyncResponse>('/v1/records/sync', {
          method: 'POST',
          body: JSON.stringify({ events: batch.map(toEvent) }),
          signal: ctl.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (e) {
      // 네트워크·5xx·401·429 — 요청 전체 실패. 큐 그대로(API 3-1). 기다리던 화면은 '연결되면 올릴게요'로.
      // 서버에 닿지도 못한 실패(fetch TypeError — 오프라인)는 '보냄' 표시를 되돌려 합치기가 되게. 시간 초과(abort)·응답 있는 실패는 들어갔을 수 있어 그대로
      ids.forEach((id) => inFlight.delete(id));
      if (e instanceof TypeError) writeQueue(unmarkSent(queue(), ids, wasSent));
      else listeners.forEach((l) => l());
      for (const id of ids) waiters.get(id)?.(null);
      return;
    }
    ids.forEach((id) => inFlight.delete(id));
    const settled = new Set(res.results.map((r) => r.clientEventId));
    writeQueue(dropSettled(queue(), settled));
    // 기다리는 화면이 없는(뒤에서 올라간) 결과 중 사용자가 알아야 할 것: 거절, 그리고 내 수정이 아닌 서버본으로 바뀐 충돌(API 3-1, 리뷰 11-02)
    const byId = new Map(batch.map((x) => [x.clientEventId, x]));
    let lost = 0;
    let conflicted = 0;
    let message = '';
    for (const r of res.results) {
      const w = waiters.get(r.clientEventId);
      if (w) w(r);
      else if (r.status === 'rejected') {
        lost += 1;
        message ||= r.error?.message ?? '';
      } else if (r.status === 'conflict') {
        const sent = byId.get(r.clientEventId);
        if (!(sent && r.record && sameAsSent(sent, r.record as unknown as Parameters<typeof sameAsSent>[1])))
          conflicted += 1;
      }
    }
    if (lost || conflicted) {
      const parts = [
        lost ? `올리지 못한 기록 ${lost}개${message ? ` · ${message}` : ''}` : '',
        conflicted ? `다른 기기에서 고친 내용으로 바뀐 기록 ${conflicted}개` : '',
      ].filter(Boolean);
      rejectedNotice = { count: (rejectedNotice?.count ?? 0) + lost + conflicted, message: parts.join(' · ') };
      listeners.forEach((l) => l());
    }
    // 이 묶음에서 하나도 안 빠졌으면 멈춤 — 같은 묶음을 쉬지 않고 다시 보내지 않게(리뷰 11-02). 길이로 보면 보내는 사이 새로 넣은 항목 때문에 멈춰 버려서 id 로(#124)
    if (![...ids].some((id) => settled.has(id))) return;
  }
}

// 큐를 바꾸고 바로 올린 뒤 그 항목 결과를 잠깐 기다린다. 큐에 그 항목이 없으면(안 보낸 create 에 합쳐짐·빠짐) 기다릴 게 없음
async function write(next: QueueItem[], clientEventId: string): Promise<SyncResult | null> {
  writeQueue(next);
  if (!next.some((x) => x.clientEventId === clientEventId)) {
    void flush();
    return null;
  }
  const result = new Promise<SyncResult | null>((resolve) => waiters.set(clientEventId, resolve));
  void flush();
  const r = await Promise.race([result, new Promise<null>((ok) => setTimeout(() => ok(null), WAIT_MS))]);
  waiters.delete(clientEventId);
  return r;
}

function outcome(r: SyncResult | null, clientEventId: string): WriteOutcome {
  if (!r) return { kind: 'queued', clientEventId };
  if (r.status === 'rejected')
    throw new ApiError(400, r.error?.code ?? 'VALIDATION', r.error?.message ?? '올리지 못했어요');
  if (r.status === 'conflict')
    throw new ApiError(409, 'RECORD_CONFLICT', '다른 기기에서 먼저 고쳤어요', { record: r.record });
  if (!r.record) return { kind: 'queued', clientEventId }; // deleted — 돌려줄 행 없음
  return {
    kind: 'saved',
    result: { record: r.record, warnings: r.warnings ?? [], duplicate: r.status === 'duplicate' },
  };
}

const newId = () => globalThis.crypto?.randomUUID?.() ?? uuidV4();

// 누른 시각 = 폰 시각 + 마지막으로 잰 서버와의 차이. 폰 시계가 2분 넘게 빠르면 FUTURE_TIME, 느리면 '끝이 시작보다 앞' 으로 거절돼서(리뷰 11-02)
let serverOffsetMs = 0;
const nowIso = () => new Date(Date.now() + serverOffsetMs).toISOString();

// ── 읽기

// 오늘 묶음. 성공하면 기기에 남기고(23번 오프라인 화면용 — 기기에 남기는 응답은 이것 하나, 코드설계 2-2),
// 서버에 못 닿으면 마지막 것을 보여 준다. 어느 쪽이든 올리기 전 기록을 진행에 더한다(근사).
export async function getToday(signal?: AbortSignal): Promise<Today> {
  let body: TodayBody & { server_now?: string };
  let offline = false;
  try {
    body = await call<TodayBody & { server_now?: string }>('/v1/today', { signal });
    serverOffsetMs = clockOffset(body.server_now, Date.now());
    qSet(TODAY_KEY, JSON.stringify({ owner: ownerNow(), body }));
    void flush(); // 서버가 살아 있으면 남은 큐도 올린다
  } catch (e) {
    const cached = readTodayCache();
    if (!cached || signal?.aborted || (e instanceof ApiError && e.status < 500 && e.status !== 429)) throw e;
    body = cached;
    offline = true;
  }
  const fetchedAt = Date.now();
  const q = queue();
  return {
    ...body,
    challenges: withPending(body.challenges, q, inFlight),
    timer: timerAfterQueue(body.timer, q),
    offsetMs: offline ? 0 : clockOffset(body.server_now, fetchedAt),
    fetchedAt,
    offline,
    pending: pendingCount(q, inFlight),
  };
}

function readTodayCache(): (TodayBody & { server_now?: string }) | null {
  try {
    const s = JSON.parse(qGet(TODAY_KEY) ?? 'null') as { owner: string | null; body: TodayBody } | null;
    return s && s.owner === ownerNow() ? s.body : null;
  } catch {
    return null;
  }
}

// 10번 시트 목록. week = 'current' 또는 월요일. 서버에서만(올리기 전 기록은 안 보임 — 토스트·⏳ 로 대신).
export function getRecords(week: string, challengeId?: string, signal?: AbortSignal): Promise<RecordList> {
  return call<RecordList>(`/v1/records?week=${week}${challengeId ? `&challengeId=${challengeId}` : ''}`, { signal });
}

// ── 쓰기(전부 큐 → sync)

// 3초 기록. 끝 시각은 누른 때(오프라인이면 올릴 때와 다름 — 서버가 endedAt 필수로 받는다).
export async function createRecord(body: Omit<CreateRecord, 'clientEventId'>): Promise<WriteOutcome> {
  const clientEventId = newId();
  const item: QueueItem = { op: 'create', clientEventId, ...body, endedAt: body.endedAt ?? nowIso() };
  return outcome(await write(enqueueCreate(queue(), item), clientEventId), clientEventId);
}

// 10번 시트 저장. 다른 기기가 먼저 고쳤으면 ApiError RECORD_CONFLICT(details.record = 서버본).
export async function patchRecord(id: string, body: UpdateRecord): Promise<WriteOutcome> {
  const { baseRev, ...fields } = body;
  const clientEventId = newId();
  const next = enqueueUpdate(queue(), { recordId: id }, baseRev, fields as QueueFields, clientEventId);
  return outcome(await write(next, clientEventId), clientEventId);
}

// 토스트 '되돌리기'·삭제·24번 '안 했어요'. 서버 기록은 id, 아직 서버 id 를 모르는 내 기록은 { clientEventId }.
export async function deleteRecord(target: string | { clientEventId: string }): Promise<void> {
  const t: Target = typeof target === 'string' ? { recordId: target } : target;
  const clientEventId = newId();
  outcome(await write(enqueueDelete(queue(), t, clientEventId), clientEventId), clientEventId);
}

// 타이머 끝. 끝 시각은 누른 때(24번이면 고친 시각). 이미 꺼졌으면 duplicate. 24시간 넘으면 ApiError TIMER_TOO_LONG.
export async function stopTimer(recordId: string, endedAt?: string): Promise<WriteOutcome> {
  const clientEventId = newId();
  const item: QueueItem = { op: 'timer_stop', clientEventId, recordId, endedAt: endedAt ?? nowIso() };
  return outcome(await write(enqueueCreate(queue(), item), clientEventId), clientEventId);
}

// 타이머 시작 — 시작 시각은 서버가 정한다. 켜진 게 있으면 409 TIMER_RUNNING(details.timer). 큐에 안 넣는다(코드설계 2-2).
export function startTimer(challengeId: string): Promise<StartTimerResult> {
  return call<StartTimerResult>('/v1/timer', {
    method: 'POST',
    body: JSON.stringify({ clientEventId: newId(), challengeId }),
  });
}

// ── 언제 올리나: 앱이 앞으로 올 때 · 웹 online 이벤트 · 큐가 남았으면 30초마다(NetInfo 없이, 11-02 결정)
export function startSyncLoop(): () => void {
  void flush();
  const sub = AppState.addEventListener('change', (s) => {
    if (s === 'active') void flush();
  });
  const onOnline = () => void flush();
  const web = Platform.OS === 'web' && typeof window !== 'undefined';
  if (web) window.addEventListener('online', onOnline);
  const iv = setInterval(() => {
    if (queue().length) void flush();
  }, 30_000);
  return () => {
    sub.remove();
    if (web) window.removeEventListener('online', onOnline);
    clearInterval(iv);
  };
}

// crypto.randomUUID 가 없는 런타임용(서버는 uuid 만 받는다)
function uuidV4(): string {
  const b = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
