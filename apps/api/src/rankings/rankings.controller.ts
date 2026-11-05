import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { RankingDto, RankingQueryDto } from './rankings.dto.js';
import { RankingsService } from './rankings.service.js';

// GET /v1/rankings(#124, 화면 30) — 개인 채움률 순위. 친구·그룹 범위, 이번 주·이번 달.
@ApiTags('rankings')
@ApiBearerAuth()
@Controller('rankings')
export class RankingsController {
  constructor(private readonly rankings: RankingsService) {}

  @Get()
  @ApiOkResponse({
    type: RankingDto,
    description:
      '닉네임·채움률만(기록 시각·챌린지 안 나감). 숨긴 사람은 목록·인원 수에서 빠짐. 그룹 범위는 내 그룹만(아니면 404)',
  })
  get(@Req() req: AuthedRequest, @Query() q: RankingQueryDto): Promise<RankingDto> {
    return this.rankings.get(req.user, q);
  }
}
