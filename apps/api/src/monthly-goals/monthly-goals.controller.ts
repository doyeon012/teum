import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { apiError } from '../common/errors.js';
import { currentMonth, isMonthKey, shiftMonth } from './month.js';
import { CreateMonthlyGoalDto, MonthlyGoalDto, MonthlyGoalsDto, UpdateMonthlyGoalDto } from './monthly-goals.dto.js';
import { MonthlyGoalsService } from './monthly-goals.service.js';

// API monthly-goals(4, #37) — 17번 다음 달 목표 · 8번 위 이번 달 목표 · 13번 연결 고르기.
@ApiTags('monthly-goals')
@ApiBearerAuth()
@Controller('monthly-goals')
export class MonthlyGoalsController {
  constructor(private readonly goals: MonthlyGoalsService) {}

  @Get()
  @ApiQuery({ name: 'month', required: false, description: "'current'(기본, 이번 주 목요일이 든 달) · 'next' · 'YYYY-MM'" })
  @ApiOkResponse({ type: MonthlyGoalsDto })
  list(@Req() req: AuthedRequest, @Query('month') raw?: string): Promise<MonthlyGoalsDto> {
    const cur = currentMonth(new Date());
    const month = !raw || raw === 'current' ? cur : raw === 'next' ? shiftMonth(cur, 1) : raw;
    if (!isMonthKey(month)) throw apiError('VALIDATION', "달은 'current' · 'next' · 'YYYY-MM'이에요");
    return this.goals.list(req.user.id, month);
  }

  @Post()
  @ApiCreatedResponse({ type: MonthlyGoalDto, description: '이번 달·다음 달만(400). copyFrom 이면 그 목표를 복사(지난달 불러오기). 한 달 10개까지' })
  create(@Req() req: AuthedRequest, @Body() body: CreateMonthlyGoalDto): Promise<MonthlyGoalDto> {
    return this.goals.create(req.user.id, body);
  }

  @Patch(':id')
  @ApiOkResponse({ type: MonthlyGoalDto, description: "문장·숫자·카테고리·'끝냈어요'(done). 지난달까지만, 더 옛날은 400" })
  update(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: UpdateMonthlyGoalDto): Promise<MonthlyGoalDto> {
    return this.goals.update(req.user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse({ description: '지우기 — 연결된 기간 목표는 연결만 풀림. 지난달까지만' })
  async remove(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    await this.goals.remove(req.user.id, id);
  }
}
