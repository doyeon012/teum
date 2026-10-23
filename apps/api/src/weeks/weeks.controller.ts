import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { apiError } from '../common/errors.js';
import { parseWeek } from '../common/kst.js';
import { checkBlocks } from '../timetables/timetables.service.js';
import { computeGap } from './gap.js';
import { GapDto, GapPreviewDto, WeekDto } from './weeks.dto.js';
import { WeeksService } from './weeks.service.js';

// API weeks(5) 중 미리보기 + 이번 주 묶음. 예외·쉬어가기·조정은 ④.
@ApiTags('weeks')
@ApiBearerAuth()
@Controller('weeks')
export class WeeksController {
  constructor(private readonly weeks: WeeksService) {}

  @Get(':week')
  @ApiOkResponse({
    type: WeekDto,
    description: '없으면 그 주 행을 만든다(기본 시간표로 틈 계산). 시간표 없으면 409 NO_TIMETABLE',
  })
  week(@Req() req: AuthedRequest, @Param('week') raw: string): Promise<WeekDto> {
    const weekStart = parseWeek(raw, new Date());
    if (!weekStart) throw apiError('VALIDATION', "주는 'current' 또는 지난 52주~다음 주 월요일 날짜예요");
    return this.weeks.get(req.user.id, weekStart, req.user.mealsAsGap);
  }

  @Post('preview')
  @HttpCode(200)
  @ApiOkResponse({ type: GapDto, description: '저장하지 않고 틈만 계산' })
  preview(@Body() body: GapPreviewDto): GapDto {
    checkBlocks(body.blocks);
    return computeGap(body.blocks, body.mealsAsGap);
  }
}
