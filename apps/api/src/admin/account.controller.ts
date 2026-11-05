import { Controller, Delete, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { AccountService } from './account.service.js';

// DELETE /v1/me — 탈퇴, POST /v1/me/logout-all — 모든 기기에서 로그아웃(푸시 구독도 지움, #124). 경로는 me 지만 여러 모듈의 개인 내용을 한 트랜잭션으로 지워야 해서 맨 위 admin 에(users 는 맨 아래, #41·#90).
@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Delete()
  @HttpCode(204)
  @ApiNoContentResponse({
    description:
      '탈퇴. 이름·이메일·기록·시간표 일정·카테고리·이번 주만 다른 일정을 지우고, 혼자 챌린지 이름·문의 본문은 가림. 그룹은 전부 나감(주인이면 넘김). 확정 숫자만 남음. 토큰 전부 무효',
  })
  withdraw(@Req() req: AuthedRequest): Promise<void> {
    return this.account.withdraw(req.user.id);
  }

  @Post('logout-all')
  @HttpCode(204)
  @ApiNoContentResponse({
    description: '모든 기기에서 로그아웃 — 토큰 전부 무효 + 내 푸시 구독 삭제·대기 알림 취소. 이 기기도 다시 로그인',
  })
  logoutAll(@Req() req: AuthedRequest): Promise<void> {
    return this.account.logoutAll(req.user.id);
  }
}
