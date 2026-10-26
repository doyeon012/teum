// 기록 쓰기는 이 파일 한 곳으로(코드설계 2-2). ①은 POST /records 를 바로 부르고, ② 오프라인 이슈에서 여기만 큐 + /records/sync 로 바꾼다(10-26 결정).
import type { components } from '@/api/schema';
import { call } from '@/lib/api';

export type Today = components['schemas']['TodayDto'];
export type TodayChallenge = components['schemas']['TodayChallengeDto'];
export type RecordResult = components['schemas']['RecordResultDto'];
export type RecordItem = components['schemas']['RecordItemDto'];
export type RecordList = components['schemas']['RecordListDto'];
type UpdateRecord = components['schemas']['UpdateRecordDto'];
type CreateRecord = components['schemas']['CreateRecordDto'];

export function getToday(signal?: AbortSignal): Promise<Today> {
  return call<Today>('/v1/today', { signal });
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

// 토스트 '되돌리기'. 멱등.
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
