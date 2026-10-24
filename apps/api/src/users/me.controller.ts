import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { MeDto, UpdateMeDto } from './me.dto.js';
import { MeService } from './me.service.js';

// API me(4): GET·PATCH + DELETE(탈퇴)·logout-all(설정 18번). 알림 설정·개수는 그 테이블이 생길 때 더한다.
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

  @Post('logout-all')
  @HttpCode(204)
  @ApiNoContentResponse({ description: '모든 기기에서 로그아웃. 이 기기도 다시 로그인' })
  logoutAll(@Req() req: AuthedRequest): Promise<void> {
    return this.me.logoutAll(req.user);
  }

  @Delete()
  @HttpCode(204)
  @ApiNoContentResponse({ description: '탈퇴. 이름·이메일 삭제, 토큰 전부 무효' })
  withdraw(@Req() req: AuthedRequest): Promise<void> {
    return this.me.withdraw(req.user);
  }
}
