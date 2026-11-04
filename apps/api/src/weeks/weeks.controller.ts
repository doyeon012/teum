import { Body, Controller, Get, HttpCode, Param, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { apiError } from '../common/errors.js';
import { kstWeekStart, parseWeek } from '../common/kst.js';
import { checkBlocks } from '../timetables/timetables.service.js';
import { computeGap } from './gap.js';
import {
  GapDto,
  GapPreviewDto,
  PutWeekExceptionsDto,
  PutWeekRestDto,
  PutWeekShiftsDto,
  PutWeekTimetableDto,
  WeekDto,
} from './weeks.dto.js';
import { WeeksService } from './weeks.service.js';

// API weeks 중 미리보기 + 이번 주 묶음 + 이번 주만 다른 일정(#30) + 쉬어가기(#34) + 이번 주 시간표 바꾸기(#32). 조정 저장은 challenges(#33).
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

  @Put(':week/exceptions')
  @ApiOkResponse({
    type: WeekDto,
    description:
      '이번 주만 다른 일정 통째로 바꿈 → 다시 계산한 그 주 묶음. 이번 주만(다음 주는 400), 확정된 주는 409 PERIOD_FINALIZED',
  })
  putExceptions(
    @Req() req: AuthedRequest,
    @Param('week') raw: string,
    @Body() body: PutWeekExceptionsDto,
  ): Promise<WeekDto> {
    const now = new Date();
    const weekStart = parseWeek(raw, now);
    const thisWeek = kstWeekStart(now);
    // 다음 주는 막는다 — 다음 주 행을 지금 시간표로 굳히면 그 뒤 시간표를 고쳐도 다음 주에 안 들어가서(리뷰 11-02)
    if (!weekStart || weekStart !== thisWeek) throw apiError('VALIDATION', '이번 주만 바꿀 수 있어요');
    return this.weeks.putExceptions(req.user.id, weekStart, req.user.mealsAsGap, body.exceptions);
  }

  @Put(':week/shifts')
  @ApiOkResponse({
    type: WeekDto,
    description:
      '이번 주 근무표 통째로(#31) → 다시 계산한 그 주 묶음. 근무·근무 뒤 잠이 바쁜 시간으로. 이번 주만(400), 하루 코드 하나, 지금 쓰는 내 코드만(404), 확정된 주 409',
  })
  putShifts(@Req() req: AuthedRequest, @Param('week') raw: string, @Body() body: PutWeekShiftsDto): Promise<WeekDto> {
    const now = new Date();
    const weekStart = parseWeek(raw, now);
    if (!weekStart || weekStart !== kstWeekStart(now)) throw apiError('VALIDATION', '이번 주만 바꿀 수 있어요');
    return this.weeks.putShifts(req.user.id, weekStart, req.user.mealsAsGap, body.shifts);
  }

  @Put(':week/timetable')
  @ApiOkResponse({
    type: WeekDto,
    description:
      '이번 주에 쓸 시간표 바꾸기(학기 → 방학 같은) → 다시 계산한 그 주 묶음. 이번 주만(400), 내 시간표가 아니거나 보관됐으면 404, 확정된 주 409. 기본 시간표는 그대로(다음 주부터는 기본)',
  })
  putTimetable(
    @Req() req: AuthedRequest,
    @Param('week') raw: string,
    @Body() body: PutWeekTimetableDto,
  ): Promise<WeekDto> {
    const now = new Date();
    const weekStart = parseWeek(raw, now);
    if (!weekStart || weekStart !== kstWeekStart(now)) throw apiError('VALIDATION', '이번 주만 바꿀 수 있어요');
    return this.weeks.setTimetable(req.user.id, weekStart, req.user.mealsAsGap, body.timetableId);
  }

  @Put(':week/rest')
  @ApiOkResponse({
    type: WeekDto,
    description:
      '이번 주 쉬어가기 켜기/끄기 → 그 주 묶음. 이번 주만(지난 주·다음 주는 400 — 지나간 주를 뒤늦게 쉬어 연속을 살리지 못하게), 확정된 주는 409 PERIOD_FINALIZED',
  })
  putRest(@Req() req: AuthedRequest, @Param('week') raw: string, @Body() body: PutWeekRestDto): Promise<WeekDto> {
    const now = new Date();
    const weekStart = parseWeek(raw, now);
    if (!weekStart || weekStart !== kstWeekStart(now)) throw apiError('VALIDATION', '이번 주만 쉬어갈 수 있어요');
    return this.weeks.setRest(req.user.id, weekStart, req.user.mealsAsGap, body.on);
  }

  @Post('preview')
  @HttpCode(200)
  @ApiOkResponse({ type: GapDto, description: '저장하지 않고 틈만 계산' })
  preview(@Body() body: GapPreviewDto): GapDto {
    checkBlocks(body.blocks);
    return computeGap(body.blocks, body.mealsAsGap);
  }
}
