import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { AcceptBattleDto, BattleDto, BattleInvitePreviewDto, CreateBattleDto, GroupBattleDto } from './battles.dto.js';
import { BattlesService } from './battles.service.js';

// API battles(#42) — 대결 초대 만들기·우리 그룹 대결·초대 미리보기·수락·그만두기. 점수·14번 화면 숫자는 #43.
@ApiTags('battles')
@ApiBearerAuth()
@Controller()
export class BattlesController {
  constructor(private readonly battles: BattlesService) {}

  @Post('groups/:id/battles')
  @ApiCreatedResponse({
    type: BattleDto,
    description:
      '대결 초대(status=invited) — 그룹 주인만(403), 2명 이상(409 GROUP_TOO_SMALL), 살아 있는 대결이 있으면 409 BATTLE_ACTIVE',
  })
  @ApiConflictResponse({ description: 'GROUP_TOO_SMALL · BATTLE_ACTIVE' })
  create(
    @Req() req: AuthedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: CreateBattleDto,
  ): Promise<BattleDto> {
    return this.battles.create(req.user, id, body);
  }

  @Get('groups/:id/battle')
  @ApiOkResponse({
    type: GroupBattleDto,
    description: '우리 그룹의 살아 있는 대결(그만뒀어도 그 주가 아직이면 이번 주까지로). 그룹 멤버만(404)',
  })
  async current(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string): Promise<GroupBattleDto> {
    return { battle: await this.battles.current(req.user, id), season: await this.battles.season(id) };
  }

  @Throttle({ default: { ttl: 60_000, limit: 30 } }) // 코드 맞히기를 좁게(그룹 초대와 같은 폭)
  @Get('battles/invite/:code')
  @ApiOkResponse({
    type: BattleInvitePreviewDto,
    description: '대결 초대 미리보기 + 내가 주인인 그룹(수락 가능 여부). 끝난 초대 404',
  })
  preview(@Req() req: AuthedRequest, @Param('code') code: string): Promise<BattleInvitePreviewDto> {
    return this.battles.preview(req.user, code);
  }

  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @Post('battles/invite/:code/accept')
  @HttpCode(200)
  @ApiOkResponse({
    type: BattleDto,
    description:
      '내가 주인인 그룹으로 수락 → 다음 주 월요일부터. 멤버 2명 미만 409, 이미 대결 중 409 BATTLE_ACTIVE, 주인 아님 403',
  })
  accept(@Req() req: AuthedRequest, @Param('code') code: string, @Body() body: AcceptBattleDto): Promise<BattleDto> {
    return this.battles.accept(req.user, code, body);
  }

  @Post('battles/:id/stop')
  @HttpCode(204)
  @ApiNoContentResponse({
    description: '그만두기 — 이번 주까지. 양쪽 그룹 주인 누구나(멤버 아니면 404, 주인 아니면 403). 멱등',
  })
  async stop(@Req() req: AuthedRequest, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    await this.battles.stop(req.user, id);
  }
}
