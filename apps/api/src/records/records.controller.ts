import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { apiError } from '../common/errors.js';
import { parseWeek } from '../common/kst.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import {
  CreateRecordDto,
  RecordListDto,
  RecordResultDto,
  StartTimerDto,
  StartTimerResultDto,
  StopTimerDto,
  TodayDto,
  UpdateRecordDto,
} from './records.dto.js';
import { RecordsService } from './records.service.js';
import { SyncRequestDto, SyncResponseDto } from './sync.dto.js';
import { SyncService } from './sync.service.js';

// API records 중 목록·3초 기록·고치기·되돌리기·sync(5). 타이머는 아래 TimerController.
@ApiTags('records')
@ApiBearerAuth()
@Controller('records')
export class RecordsController {
  constructor(
    private readonly records: RecordsService,
    private readonly syncer: SyncService,
  ) {}

  // 폰 큐 올리기(API 3-1). 앱의 기록 쓰기는 전부 여기로(코드설계 2-2). 항목별 결과, 4xx 는 그 항목만 rejected
  @Post('sync')
  @HttpCode(200)
  @ApiOkResponse({ type: SyncResponseDto, description: '보낸 순서대로 created·duplicate·updated·deleted·conflict·rejected' })
  async sync(@Req() req: AuthedRequest, @Body() body: SyncRequestDto): Promise<SyncResponseDto> {
    return { results: await this.syncer.sync(req.user, body.events) };
  }

  @Get()
  @ApiQuery({ name: 'week', required: false, description: "'current'(기본) 또는 KST 월요일" })
  @ApiQuery({ name: 'challengeId', required: false, format: 'uuid' })
  @ApiOkResponse({ type: RecordListDto, description: '그 주와 겹치는 기록 목록 + 겹침 id' })
  list(
    @Req() req: AuthedRequest,
    @Query('week') raw?: string,
    @Query('challengeId', new ParseUUIDPipe({ optional: true })) challengeId?: string,
  ): Promise<RecordListDto> {
    const weekStart = parseWeek(raw ?? 'current', new Date());
    if (!weekStart) throw apiError('VALIDATION', "주는 'current' 또는 지난 52주~다음 주 월요일 날짜예요");
    return this.records.list(req.user, weekStart, challengeId);
  }

  @Patch(':id')
  @ApiOkResponse({ type: RecordResultDto, description: '보낸 칸만. 겹치면 warnings OVERLAP' })
  @ApiConflictResponse({ description: 'RECORD_CONFLICT — baseRev 가 서버 rev 와 다름. details.record 에 서버본' })
  update(
    @Req() req: AuthedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateRecordDto,
  ): Promise<RecordResultDto> {
    return this.records.update(req.user, id, body);
  }

  @Post()
  @ApiCreatedResponse({
    type: RecordResultDto,
    description:
      '멱등(clientEventId). 겹치면 warnings OVERLAP(저장은 됨). 같은 ID 재전송이면 duplicate=true 로 기존 행',
  })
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
  @ApiOkResponse({
    type: TodayDto,
    description: '오늘 틈 몫·남은 틈·연속·챌린지 진행·추정 길이·제안·빈 상태. 요청 하나',
  })
  today(@Req() req: AuthedRequest): Promise<TodayDto> {
    return this.records.today(req.user);
  }
}

// POST /v1/timer · /v1/timer/stop — 서버 시각 기준, 한 사람당 하나(API 3-2). 시작은 온라인에서만(폰이 버튼을 막음).
@ApiTags('records')
@ApiBearerAuth()
@Controller('timer')
export class TimerController {
  constructor(private readonly records: RecordsService) {}

  @Post()
  @ApiCreatedResponse({ type: StartTimerResultDto, description: '멱등(clientEventId). 시작 시각은 서버 지금' })
  @ApiConflictResponse({ description: 'TIMER_RUNNING — 이미 켜진 타이머가 있음. details.timer 에 그 타이머' })
  start(@Req() req: AuthedRequest, @Body() body: StartTimerDto): Promise<StartTimerResultDto> {
    return this.records.startTimer(req.user, body);
  }

  @Post('stop')
  @HttpCode(200)
  @ApiOkResponse({ type: RecordResultDto, description: '끝난 기록. 이미 꺼져 있었으면 duplicate=true + 그 행' })
  @ApiUnprocessableEntityResponse({
    description: 'TIMER_TOO_LONG — 24시간 넘음(24번 시트에서 끝 시각을 고쳐 다시) · FUTURE_TIME',
  })
  stop(@Req() req: AuthedRequest, @Body() body: StopTimerDto): Promise<RecordResultDto> {
    return this.records.stopTimer(req.user, body);
  }
}
