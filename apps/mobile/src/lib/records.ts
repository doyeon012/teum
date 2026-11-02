// 기록 쓰기는 이 파일 한 곳으로(코드설계 2-2). ①은 POST /records 를 바로 부르고, ② 오프라인 이슈에서 여기만 큐 + /records/sync 로 바꾼다(10-26 결정).
import type { components } from '@/api/schema';
import { call } from '@/lib/api';
import { clockOffset } from '@/lib/timer';

// offsetMs = 받은 순간 서버 시각 − 폰 시각(타이머 경과를 서버 기준으로, lib/timer.ts), fetchedAt = 받은 순간 폰 시각
export type Today = components['schemas']['TodayDto'] & { offsetMs: number; fetchedAt: number };
export type Timer = components['schemas']['TimerDto'];
type StartTimerResult = components['schemas']['StartTimerResultDto'];
export type TodayChallenge = components['schemas']['TodayChallengeDto'];
export type RecordResult = components['schemas']['RecordResultDto'];
export type RecordItem = components['schemas']['RecordItemDto'];
export type RecordList = components['schemas']['RecordListDto'];
type UpdateRecord = components['schemas']['UpdateRecordDto'];
type CreateRecord = components['schemas']['CreateRecordDto'];

export async function getToday(signal?: AbortSignal): Promise<Today> {
  const body = await call<components['schemas']['TodayDto'] & { server_now?: string }>('/v1/today', { signal });
  const fetchedAt = Date.now();
  return { ...body, offsetMs: clockOffset(body.server_now, fetchedAt), fetchedAt };
}

// 기기가 만든 clientEventId 로 멱등 — 같은 탭을 두 번 보내도 한 번만 저장된다.
export function createRecord(body: Omit<CreateRecord, 'clientEventId'>): Promise<RecordResult> {
  const clientEventId = globalThis.crypto?.randomUUID?.() ?? uuidV4();
  return call<RecordResult>('/v1/records', { method: 'POST', body: JSON.stringify({ clientEventId, ...body }) });
}

// 10번 시트 목록. week = 'current' 또는 월요일.
export function getRecords(week: string, challengeId?: string, signal?: AbortSignal): Promise<RecordList> {
  return call<RecordList>(`/v1/records?week=${week}${challengeId ? `&challengeId=${challengeId}` : ''}`, { signal });
}

// 10번 시트 저장. baseRev 가 어긋나면 409 RECORD_CONFLICT(다른 기기가 먼저 고침).
export function patchRecord(id: string, body: UpdateRecord): Promise<RecordResult> {
  return call<RecordResult>(`/v1/records/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
}

// 타이머 시작 — 시작 시각은 서버가 정한다. 켜진 게 있으면 409 TIMER_RUNNING(details.timer). 오프라인 큐에 안 넣는다(서버가 하나 제약을 지켜야 해서, 코드설계 2-2).
export function startTimer(challengeId: string): Promise<StartTimerResult> {
  const clientEventId = globalThis.crypto?.randomUUID?.() ?? uuidV4();
  return call<StartTimerResult>('/v1/timer', { method: 'POST', body: JSON.stringify({ clientEventId, challengeId }) });
}

// 타이머 끝. endedAt 없으면 서버 지금, 24번 시트면 고친 시각. 이미 꺼졌으면 duplicate=true. 24시간 넘으면 422 TIMER_TOO_LONG.
export function stopTimer(recordId: string, endedAt?: string): Promise<RecordResult> {
  return call<RecordResult>('/v1/timer/stop', {
    method: 'POST',
    body: JSON.stringify({ recordId, ...(endedAt ? { endedAt } : {}) }),
  });
}

// 토스트 '되돌리기'. 24번 '안 했어요'도 이것. 멱등.
export function deleteRecord(id: string): Promise<void> {
  return call<void>(`/v1/records/${id}`, { method: 'DELETE' });
}

// crypto.randomUUID 가 없는 런타임용(서버는 uuid 만 받는다)
function uuidV4(): string {
  const b = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
