import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { apiError } from '../common/errors.js';
import { parseWeek } from '../common/kst.js';
import { ReviewDto, SubmitReviewDto } from './review.dto.js';
import { ReviewService } from './review.service.js';
import { MonthReviewDto } from './month-review.dto.js';
import { MonthReviewService } from './month-review.service.js';
import { currentMonth, isMonthKey, shiftMonth } from '../monthly-goals/month.js';

const WEEK_MSG = "주는 'current' 또는 지난 52주~이번 주 월요일 날짜예요";

// API review 중 주 회고 둘. 월 회고는 아래 MonthReviewController(#37). 경로는 weeks 밑이지만 집계라 review 모듈 소유.
@ApiTags('review')
@ApiBearerAuth()
@Controller('weeks')
export class ReviewController {
  constructor(private readonly review: ReviewService) {}

  @Get(':week/review')
  @ApiOkResponse({ type: ReviewDto, description: "회고 한 장. 확정 전엔 계산값(finalized=false → '바뀔 수 있어요'), 뒤엔 저장값. 마감 뒤 기록은 안 셈" })
  get(@Req() req: AuthedRequest, @Param('week') raw: string): Promise<ReviewDto> {
    const weekStart = parseWeek(raw, new Date());
    if (!weekStart) throw apiError('VALIDATION', WEEK_MSG);
    return this.review.get(req.user, weekStart);
  }

  @Post(':week/review')
  @HttpCode(200)
  @ApiOkResponse({ type: ReviewDto, description: "회고 끝내기: 주 챌린지마다 carry('다음 주로', 같은 목표로 다음 주 행) / stop. 안 보낸 건 stop. 멱등(덮어씀). 이번 주·지난 주만" })
  submit(@Req() req: AuthedRequest, @Param('week') raw: string, @Body() body: SubmitReviewDto): Promise<ReviewDto> {
    const weekStart = parseWeek(raw, new Date());
    if (!weekStart) throw apiError('VALIDATION', WEEK_MSG);
    return this.review.submit(req.user, weekStart, body.choices);
  }
}

// GET /v1/months/{month}/review(#37) — 월 목표마다 쌓인 시간·횟수 + 그 달 달 챌린지 결과
@ApiTags('review')
@ApiBearerAuth()
@Controller('months')
export class MonthReviewController {
  constructor(private readonly review: MonthReviewService) {}

  @Get(':month/review')
  @ApiOkResponse({ type: MonthReviewDto, description: "'current'(이번 주 목요일이 든 달) · 'last' · 'YYYY-MM'(이번 달까지 — 다음 달은 400)" })
  get(@Req() req: AuthedRequest, @Param('month') raw: string): Promise<MonthReviewDto> {
    const cur = currentMonth(new Date());
    const month = raw === 'current' ? cur : raw === 'last' ? shiftMonth(cur, -1) : raw;
    if (!isMonthKey(month) || month > cur) throw apiError('VALIDATION', "달은 'current' · 'last' · 이번 달까지의 'YYYY-MM'이에요");
    return this.review.get(req.user.id, month);
  }
}
