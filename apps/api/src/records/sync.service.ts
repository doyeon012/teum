import { HttpException, Injectable } from '@nestjs/common';
import { EntityNotFoundError, QueryFailedError } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { Requester } from '../challenges/challenges.service.js';
import type { ApiErrorBody } from '../common/errors.js';
import { CreateRecordDto, RecordDto, StopTimerDto, UpdateRecordDto } from './records.dto.js';
import { RecordsService } from './records.service.js';
import { SyncEventDto, SyncResultDto } from './sync.dto.js';

const CREATE_KEYS = ['clientEventId', 'challengeId', 'startedAt', 'endedAt', 'minutes', 'qty', 'source'] as const;
const UPDATE_KEYS = ['baseRev', 'challengeId', 'startedAt', 'endedAt', 'minutes', 'qty'] as const;

// POST /v1/records/sync (API 3-1, 코드설계 2-2) — 폰 큐를 순서대로. 항목마다 따로(기존 서비스 함수가 각자 트랜잭션)라
// 하나가 거절돼도 나머지는 진행한다. 4xx 는 그 항목 rejected, 5xx(DB 끊김 등)는 요청 전체 실패 — 폰이 큐를 그대로 두고 다시 보낸다.
// 다시 보내도 create 는 clientEventId 로, timer_stop 은 조건부 UPDATE 로, delete 는 원래 멱등이라 한 번만 반영된다.
@Injectable()
export class SyncService {
  constructor(private readonly records: RecordsService) {}

  async sync(me: Requester, events: SyncEventDto[], now = new Date()): Promise<SyncResultDto[]> {
    const results: SyncResultDto[] = [];
    for (const ev of events) results.push(await this.one(me, ev, now));
    return results;
  }

  private async one(me: Requester, raw: SyncEventDto, now: Date): Promise<SyncResultDto> {
    const base = { clientEventId: String((raw as { clientEventId?: unknown }).clientEventId ?? '') };
    try {
      // 모르는 칸은 버린다(forbid 아님 — 옛 앱 큐 하위 호환). op·clientEventId 가 틀리면 이 항목만 rejected
      const ev = await check(SyncEventDto, raw, false);
      // 오프라인 항목은 올린 때가 아니라 누른 때 — 빠지면 몇 시간 뒤 올린 timer_stop 이 24시간을 넘겨 거절되고 타이머가 켜진 채 남는다(리뷰 11-02)
      if ((ev.op === 'create' || ev.op === 'timer_stop') && !ev.endedAt)
        throw new HttpException({ error: { code: 'VALIDATION', message: '누른 시각(endedAt)이 필요해요' } }, 400);
      switch (ev.op) {
        case 'create': {
          const dto = await check(CreateRecordDto, pick(ev, CREATE_KEYS));
          const r = await this.records.create(me, dto, now);
          return { ...base, status: r.duplicate ? 'duplicate' : 'created', record: r.record, warnings: r.warnings };
        }
        case 'update': {
          const recordId = await this.target(me, ev);
          if (!recordId) throw new HttpException({ error: { code: 'NOT_FOUND', message: '찾을 수 없어요' } }, 404);
          const dto = await check(UpdateRecordDto, pick(ev, UPDATE_KEYS));
          const r = await this.records.update(me, recordId, dto, now);
          return { ...base, status: 'updated', record: r.record, warnings: r.warnings };
        }
        case 'delete': {
          const recordId = await this.target(me, ev);
          if (recordId) await this.records.remove(me, recordId); // 못 찾으면(그 create 가 거절됐던 것) 지울 게 없으니 그대로 deleted
          return { ...base, status: 'deleted' };
        }
        case 'timer_stop': {
          const dto = await check(StopTimerDto, { recordId: ev.recordId, endedAt: ev.endedAt });
          const r = await this.records.stopTimer(me, dto, now);
          return { ...base, status: r.duplicate ? 'duplicate' : 'updated', record: r.record, warnings: r.warnings };
        }
      }
    } catch (e) {
      // 다시 보내도 똑같이 터질 에러(제약·데이터 위반, 행 없음)는 그 항목만 거절 — 요청 전체 500 이면 그 사람 기록 쓰기가 전부 멈춘다(리뷰 11-02).
      // 연결 끊김 같은 일시적 에러만 요청 전체 실패로 남겨 폰이 큐를 그대로 두고 다시 보내게
      if (e instanceof EntityNotFoundError) return { ...base, status: 'rejected', error: { code: 'NOT_FOUND', message: '찾을 수 없어요' } };
      if (e instanceof QueryFailedError && /^2[23]/.test(String((e.driverError as { code?: string } | undefined)?.code)))
        return { ...base, status: 'rejected', error: { code: 'VALIDATION', message: '저장할 수 없는 기록이에요' } };
      if (!(e instanceof HttpException) || e.getStatus() >= 500) throw e;
      const body = e.getResponse() as Partial<ApiErrorBody>;
      const code = body.error?.code ?? 'VALIDATION';
      // 다른 기기가 먼저 고침 — 서버 최신본을 돌려줘 폰이 바꿔 끼운다
      if (code === 'RECORD_CONFLICT') {
        const record = (body.error?.details as { record?: RecordDto } | undefined)?.record;
        return { ...base, status: 'conflict', ...(record ? { record } : {}) };
      }
      return { ...base, status: 'rejected', error: { code, message: body.error?.message ?? '올리지 못했어요' } };
    }
  }

  // update·delete 의 대상: recordId 또는 targetClientEventId(폰이 만든 ID) 중 하나. 못 찾으면 null
  private async target(me: Requester, ev: SyncEventDto): Promise<string | null> {
    if (ev.recordId !== undefined) return checkId(ev.recordId);
    if (ev.targetClientEventId === undefined)
      throw new HttpException({ error: { code: 'VALIDATION', message: 'recordId 나 targetClientEventId 가 필요해요' } }, 400);
    return this.records.idByClientEventId(me.id, await checkId(ev.targetClientEventId));
  }
}

function pick<K extends keyof SyncEventDto>(ev: SyncEventDto, keys: readonly K[]): Partial<SyncEventDto> {
  const out: Partial<SyncEventDto> = {};
  for (const k of keys) if (ev[k] !== undefined) out[k] = ev[k];
  return out;
}

// 전역 ValidationPipe 와 같은 규칙(whitelist·forbidNonWhitelisted)으로 항목 하나를 검사. 틀리면 400 VALIDATION → 그 항목 rejected
async function check<T extends object>(cls: new () => T, plain: object, forbid = true): Promise<T> {
  const inst = plainToInstance(cls, plain);
  const errs = await validate(inst, { whitelist: true, forbidNonWhitelisted: forbid });
  if (errs.length) {
    const msg = errs.flatMap((er) => Object.values(er.constraints ?? {}))[0] ?? '입력을 확인해 주세요';
    throw new HttpException({ error: { code: 'VALIDATION', message: msg } }, 400);
  }
  return inst;
}

async function checkId(id: unknown): Promise<string> {
  return (await check(StopTimerDto, { recordId: id })).recordId;
}
