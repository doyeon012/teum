import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { CreateRecordDto, RecordResultDto, TodayDto } from './records.dto.js';
import { RecordsService } from './records.service.js';

// API records 중 3초 기록·되돌리기(2). 목록·수정은 '기록 수정' 이슈, 타이머·sync 는 ⑥·②.
@ApiTags('records')
@ApiBearerAuth()
@Controller('records')
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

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
