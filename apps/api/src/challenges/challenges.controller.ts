import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { apiError } from '../common/errors.js';
import { kstWeekStart, parseWeek } from '../common/kst.js';
import type { AuthedRequest } from '../auth/auth.guard.js';
import {
  AdjustmentActionDto,
  ChallengeDto,
  DismissDto,
  ChallengeResultDto,
  ChallengesWeekDto,
  CreateChallengeDto,
  JoinChallengeDto,
  SetTargetDto,
  UpdateChallengeDto,
} from './challenges.dto.js';
import { ChallengesService } from './challenges.service.js';

// API challenges(7) — 목록·만들기·고치기·끝내기·기간 목표·이어하기·참여(#38).
const WEEK_MSG = "주는 'current' 또는 지난 52주~다음 주 월요일 날짜예요";
@ApiTags('challenges')
@ApiBearerAuth()
@Controller('challenges')
export class ChallengesController {
  constructor(private readonly challenges: ChallengesService) {}

  @Get()
  @ApiQuery({ name: 'week', required: false, description: "'current'(기본) 또는 KST 월요일" })
  @ApiOkResponse({
    type: ChallengesWeekDto,
    description: '8번 정하기 화면 한 장. 틈은 그 주 행을 만들며 계산(6번과 같음)',
  })
  week(@Req() req: AuthedRequest, @Query('week') raw?: string): Promise<ChallengesWeekDto> {
    const weekStart = parseWeek(raw ?? 'current', new Date());
    if (!weekStart) throw apiError('VALIDATION', WEEK_MSG);
    return this.challenges.week(req.user, weekStart);
  }

  @Post()
  @ApiCreatedResponse({
    type: ChallengeResultDto,
    description: '만들기 + 내 참여 + 이번 기간 목표. 틈보다 크면 warnings OVER_GAP(저장은 됨)',
  })
  @ApiNotFoundResponse({ description: '내 카테고리가 아님' })
  create(@Req() req: AuthedRequest, @Body() body: CreateChallengeDto): Promise<ChallengeResultDto> {
    return this.challenges.create(req.user, body);
  }

  @Patch(':id')
  @ApiOkResponse({ type: ChallengeDto, description: '이름·카테고리·whenHint·반복만. 측정·기간은 못 바꿈(새로 만든다)' })
  update(
    @Req() req: AuthedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateChallengeDto,
  ): Promise<ChallengeDto> {
    return this.challenges.update(req.user, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse({ description: '끝내기(archived_at). 기록은 남음. 멱등' })
  archive(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    return this.challenges.archive(req.user, id);
  }

  @Put(':id/periods/:start/target')
  @ApiOkResponse({
    type: ChallengeResultDto,
    description: '내 기간 목표 설정·수정(upsert). {start} = 월요일(주) 또는 1일(달)',
  })
  @ApiConflictResponse({ description: 'PERIOD_FINALIZED — 확정된 기간' })
  setTarget(
    @Req() req: AuthedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('start') start: string,
    @Body() body: SetTargetDto,
  ): Promise<ChallengeResultDto> {
    return this.challenges.setTarget(req.user, id, start, body);
  }

  @Post(':id/members')
  @ApiCreatedResponse({
    type: ChallengeResultDto,
    description: '그룹 챌린지 참여 + 이번 기간 내 목표. 이미 참여 중이면 200(아무것도 안 바꿈 — 목표는 PUT …/target)',
  })
  @ApiNotFoundResponse({ description: '그룹 챌린지가 아님·끝남·그 그룹 멤버가 아님' })
  async join(
    @Req() req: AuthedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: JoinChallengeDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ChallengeResultDto> {
    const { joined, ...out } = await this.challenges.join(req.user, id, body);
    res.status(joined ? 201 : 200);
    return out;
  }
}

// POST /v1/weeks/{week}/continue · /adjustment(#33) — 경로는 weeks 밑이지만 member_periods 를 쓰므로 challenges 모듈 소유(코드설계 2장).
@ApiTags('challenges')
@ApiBearerAuth()
@Controller('weeks')
export class ContinueController {
  constructor(private readonly challenges: ChallengesService) {}

  @Post(':week/continue')
  @HttpCode(200)
  @ApiOkResponse({
    type: ChallengesWeekDto,
    description: '이어하기 대기를 지난 목표 그대로 그 기간에 깔고(멱등) 정하기 화면 한 장을 돌려준다',
  })
  continueWeek(@Req() req: AuthedRequest, @Param('week') raw: string): Promise<ChallengesWeekDto> {
    const weekStart = parseWeek(raw, new Date());
    if (!weekStart) throw apiError('VALIDATION', WEEK_MSG);
    return this.challenges.continueWeek(req.user, weekStart);
  }

  @Post(':week/adjustment')
  @HttpCode(204)
  @ApiNoContentResponse({
    description:
      "목표 조정(#33): apply = 고른 주 챌린지 목표를 줄임(처음이면 원래 목표·조정 시각·그때 틈을 남김), keep = '그대로'(그 주엔 다시 안 물음). 이번 주만(400), 늘리기·남의·달 챌린지·없는 것 400/404, 확정된 주 409. 앱은 /today 를 다시 읽는다",
  })
  async adjust(
    @Req() req: AuthedRequest,
    @Param('week') raw: string,
    @Body() body: AdjustmentActionDto,
  ): Promise<void> {
    const now = new Date();
    const weekStart = parseWeek(raw, now);
    if (!weekStart || weekStart !== kstWeekStart(now)) throw apiError('VALIDATION', '이번 주만 조정할 수 있어요');
    if (body.action === 'apply' && !body.targets?.length) throw apiError('VALIDATION', '바꿀 목표를 골라 주세요');
    await this.challenges.adjustWeek(req.user, weekStart, body.action === 'apply' ? (body.targets ?? []) : null);
  }
}

// POST /v1/dismissals(#35) — 앱 제안 '괜찮아요'. 이유 안 묻고 이번 주만 사라짐(다음 주엔 다시 뜰 수 있음)
@ApiTags('challenges')
@ApiBearerAuth()
@Controller('dismissals')
export class DismissalsController {
  constructor(private readonly challenges: ChallengesService) {}

  @Post()
  @HttpCode(204)
  @ApiNoContentResponse({ description: "이번 주(KST 월요일) 그 키 거절. 멱등. 키는 'suggest:<key>'" })
  async dismiss(@Req() req: AuthedRequest, @Body() body: DismissDto): Promise<void> {
    await this.challenges.dismiss(req.user, body.key, kstWeekStart(new Date()));
  }
}
