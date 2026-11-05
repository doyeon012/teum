import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { MeDto, UpdateMeDto } from './me.dto.js';
import { MeService } from './me.service.js';

// API me: GET·PATCH(설정 18번). DELETE(탈퇴)·logout-all 은 다른 모듈(그룹·푸시 구독)도 정리해야 해서 맨 위 admin 의 AccountController(#41·#124). 알림 설정은 GET /notification-prefs.
@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(private readonly me: MeService) {}

  @Get()
  @ApiOkResponse({ type: MeDto })
  get(@Req() req: AuthedRequest): MeDto {
    return this.me.toDto(req.user);
  }

  @Patch()
  @ApiOkResponse({ type: MeDto })
  update(@Req() req: AuthedRequest, @Body() body: UpdateMeDto): Promise<MeDto> {
    return this.me.update(req.user, body);
  }
}
