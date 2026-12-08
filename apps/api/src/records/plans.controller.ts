import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { apiError } from '../common/errors.js';
import { parseWeek } from '../common/kst.js';
import { CreatePlanDto, PlanDto, PlanListDto, UpdatePlanDto } from './plans.dto.js';
import { PlansService } from './plans.service.js';

// API plans(4, #207) — 틈에 넣은 계획. 숫자(틈 · 채움 · 확정)와 무관, 보여 주기만.
@ApiTags('plans')
@ApiBearerAuth()
@Controller('plans')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  @ApiQuery({ name: 'week', required: false, description: "'current'(기본) 또는 KST 월요일" })
  @ApiOkResponse({ type: PlanListDto, description: '그 주 계획(매주 + 그 주만), 요일 · 시작 시각 순' })
  list(@Req() req: AuthedRequest, @Query('week') raw?: string): Promise<PlanListDto> {
    const weekStart = parseWeek(raw ?? 'current', new Date());
    if (!weekStart) throw apiError('VALIDATION', "주는 'current' 또는 지난 52주~다음 주 월요일 날짜");
    return this.plans.list(req.user.id, weekStart);
  }

  @Post()
  @ApiCreatedResponse({ type: PlanDto })
  @ApiConflictResponse({ description: 'PLAN_OVERLAP — 같은 요일 내 다른 계획과 겹침' })
  create(@Req() req: AuthedRequest, @Body() body: CreatePlanDto): Promise<PlanDto> {
    return this.plans.create(req.user.id, body);
  }

  @Put(':id')
  @ApiOkResponse({ type: PlanDto })
  @ApiConflictResponse({ description: 'PLAN_OVERLAP' })
  update(
    @Req() req: AuthedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdatePlanDto,
  ): Promise<PlanDto> {
    return this.plans.update(req.user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    return this.plans.remove(req.user.id, id);
  }
}
