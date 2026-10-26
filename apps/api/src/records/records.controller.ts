import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';
import { apiError } from '../common/errors.js';
import { parseWeek } from '../common/kst.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { CreateRecordDto, RecordListDto, RecordResultDto, TodayDto, UpdateRecordDto } from './records.dto.js';
import { RecordsService } from './records.service.js';

// API records 중 목록·3초 기록·고치기·되돌리기(4). 타이머·sync 는 ⑥·②.
@ApiTags('records')
@ApiBearerAuth()
@Controller('records')
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

  @Get()
  @ApiQuery({ name: 'week', required: false, description: "'current'(기본) 또는 KST 월요일" })
  @ApiQuery({ name: 'challengeId', required: false, format: 'uuid' })
  @ApiOkResponse({ type: RecordListDto, description: '그 주 기록 목록(끝난 시각 기준) + 겹침 id' })
  list(@Req() req: AuthedRequest, @Query('week') raw?: string, @Query('challengeId', new ParseUUIDPipe({ optional: true })) challengeId?: string): Promise<RecordListDto> {
    const weekStart = parseWeek(raw ?? 'current', new Date());
    if (!weekStart) throw apiError('VALIDATION', "주는 'current' 또는 지난 52주~다음 주 월요일 날짜예요");
    return this.records.list(req.user, weekStart, challengeId);
  }

  @Patch(':id')
  @ApiOkResponse({ type: RecordResultDto, description: '보낸 칸만. 겹치면 warnings OVERLAP' })
  @ApiConflictResponse({ description: 'RECORD_CONFLICT — baseRev 가 서버 rev 와 다름. details.record 에 서버본' })
  update(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: UpdateRecordDto): Promise<RecordResultDto> {
    return this.records.update(req.user, id, body);
  }

  @Post()
  @ApiCreatedResponse({ type: RecordResultDto, description: '멱등(clientEventId). 겹치면 warnings OVERLAP(저장은 됨). 같은 ID 재전송이면 duplicate=true 로 기존 행' })
  create(@Req() req: AuthedRequest, @Body() body: CreateRecordDto): Promise<RecordResultDto> {
    return this.records.create(req.user, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse({ description: '되돌리기·삭제(deleted_at). 멱등' })
  remove(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    return this.records.remove(req.user, id);
  }
}

// GET /v1/today — 9번 홈 한 장. records 모듈 소유(기록 집계가 중심이라).
@ApiTags('records')
@ApiBearerAuth()
@Controller('today')
export class TodayController {
  constructor(private readonly records: RecordsService) {}

  @Get()
  @ApiOkResponse({ type: TodayDto, description: '오늘 틈 몫·남은 틈·연속·챌린지 진행·추정 길이·제안·빈 상태. 요청 하나' })
  today(@Req() req: AuthedRequest): Promise<TodayDto> {
    return this.records.today(req.user);
  }
}
