import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Allow, ArrayMaxSize, IsArray, IsIn, IsObject, IsUUID } from 'class-validator';
import { RecordDto, RecordWarningDto } from './records.dto.js';

export const SYNC_OPS = ['create', 'update', 'delete', 'timer_stop'] as const;
export type SyncOp = (typeof SYNC_OPS)[number];
export const SYNC_STATUSES = ['created', 'duplicate', 'updated', 'deleted', 'conflict', 'rejected'] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

// POST /v1/records/sync 항목 하나(API 3-1). 칸 검사는 op 별로 기존 DTO(CreateRecordDto·UpdateRecordDto·StopTimerDto)로 다시 한다 —
// 여기서는 op·id 만 보고, 나머지 칸은 받아서 넘긴다(한 항목이 틀려도 그 항목만 rejected 가 되게).
export class SyncEventDto {
  @ApiProperty({ enum: SYNC_OPS })
  @IsIn(SYNC_OPS)
  op: SyncOp;

  @ApiProperty({ format: 'uuid', description: '기기가 만든 ID. create 면 그 기록의 멱등 키, 나머지는 결과를 짝짓는 용도' })
  @IsUUID()
  clientEventId: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'update·delete·timer_stop 의 대상 기록' })
  @Allow()
  recordId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'update·delete 에서 recordId 대신 — 그 기록을 만든 create 의 clientEventId. 응답을 못 받아 서버 id 를 모르는 기록을 가리킬 때',
  })
  @Allow()
  targetClientEventId?: string;

  @ApiPropertyOptional({ description: 'update — 마지막으로 본 rev' }) @Allow() baseRev?: number;
  @ApiPropertyOptional({ format: 'uuid' }) @Allow() challengeId?: string;
  @ApiPropertyOptional({ format: 'date-time', description: '폰에서 누른 시각(오프라인이면 올릴 때가 아니라 누른 때)' })
  @Allow()
  endedAt?: string;
  @ApiPropertyOptional({ format: 'date-time' }) @Allow() startedAt?: string;
  @ApiPropertyOptional() @Allow() minutes?: number;
  @ApiPropertyOptional() @Allow() qty?: number;
  @ApiPropertyOptional({ enum: ['tap', 'plus'] }) @Allow() source?: 'tap' | 'plus';
}

export class SyncRequestDto {
  @ApiProperty({ type: [SyncEventDto], maxItems: 100, description: '순서대로 처리. 최대 100건' })
  @IsArray()
  @ArrayMaxSize(100)
  @IsObject({ each: true })
  // 항목 안은 여기서 검사하지 않는다(서비스가 항목마다 검사 → 그 항목만 rejected). 요청 전체가 400 이면 폰 큐가 영영 못 빠지고,
  // 옛 앱 큐의 모르는 칸도 거절하지 않고 버려야 하위 호환(API 1장 "sync 는 끝까지 하위 호환") — 리뷰 전 직접 발견(11-02)
  events: SyncEventDto[];
}

export class SyncErrorDto {
  @ApiProperty() code: string;
  @ApiProperty() message: string;
}

export class SyncResultDto {
  @ApiProperty() clientEventId: string;
  @ApiProperty({ enum: SYNC_STATUSES }) status: SyncStatus;
  @ApiPropertyOptional({ type: RecordDto, description: 'created·duplicate·updated = 저장된 행, conflict = 서버 최신본' })
  record?: RecordDto;
  @ApiPropertyOptional({ type: [RecordWarningDto] }) warnings?: RecordWarningDto[];
  @ApiPropertyOptional({ type: SyncErrorDto, description: 'rejected 일 때 이유' }) error?: SyncErrorDto;
}

export class SyncResponseDto {
  @ApiProperty({ type: [SyncResultDto], description: '보낸 순서 그대로' })
  results: SyncResultDto[];
}
