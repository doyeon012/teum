import { Controller, Get, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { MyStatsDto } from './stats.dto.js';
import { StatsService } from './stats.service.js';

// GET /v1/me/stats(#155) — 경로는 me 밑이지만 집계라 review 모듈 소유(회고가 weeks 밑인 것과 같음)
@ApiTags('review')
@ApiBearerAuth()
@Controller('me')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get('stats')
  @ApiOkResponse({
    type: MyStatsDto,
    description: '설정 프로필 카드 — 이번 달 채운 시간 · 평균 채움 · 연속 · 최근 6주 채움률',
  })
  me(@Req() req: AuthedRequest): Promise<MyStatsDto> {
    return this.stats.me(req.user.id);
  }
}
