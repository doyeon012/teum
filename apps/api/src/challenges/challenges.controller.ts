import { Body, Controller, Delete, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { ChallengeDto, ChallengeResultDto, CreateChallengeDto, SetTargetDto, UpdateChallengeDto } from './challenges.dto.js';
import { ChallengesService } from './challenges.service.js';

// API challenges(7) 중 만들기·고치기·끝내기·기간 목표(4). 목록(GET ?week=)·이어하기는 '이번 주 챌린지 정하기' 이슈, 참여는 ⑤.
@ApiTags('challenges')
@ApiBearerAuth()
@Controller('challenges')
export class ChallengesController {
  constructor(private readonly challenges: ChallengesService) {}

  @Post()
  @ApiCreatedResponse({ type: ChallengeResultDto, description: '만들기 + 내 참여 + 이번 기간 목표. 틈보다 크면 warnings OVER_GAP(저장은 됨)' })
  @ApiNotFoundResponse({ description: '내 카테고리가 아님' })
  create(@Req() req: AuthedRequest, @Body() body: CreateChallengeDto): Promise<ChallengeResultDto> {
    return this.challenges.create(req.user, body);
  }

  @Patch(':id')
  @ApiOkResponse({ type: ChallengeDto, description: '이름·카테고리·whenHint·반복만. 측정·기간은 못 바꿈(새로 만든다)' })
  update(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: UpdateChallengeDto): Promise<ChallengeDto> {
    return this.challenges.update(req.user, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse({ description: '끝내기(archived_at). 기록은 남음. 멱등' })
  archive(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    return this.challenges.archive(req.user, id);
  }

  @Put(':id/periods/:start/target')
  @ApiOkResponse({ type: ChallengeResultDto, description: '내 기간 목표 설정·수정(upsert). {start} = 월요일(주) 또는 1일(달)' })
  @ApiConflictResponse({ description: 'PERIOD_FINALIZED — 확정된 기간' })
  setTarget(
    @Req() req: AuthedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('start') start: string,
    @Body() body: SetTargetDto,
  ): Promise<ChallengeResultDto> {
    return this.challenges.setTarget(req.user, id, start, body);
  }
}
