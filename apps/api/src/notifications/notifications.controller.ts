import { Body, Controller, Delete, Get, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiQuery, ApiTags, ApiConflictResponse } from '@nestjs/swagger';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { apiError } from '../common/errors.js';
import {
  NotificationPrefsDto,
  PutNotificationPrefsDto,
  PutPushSubscriptionDto,
  TestPushResultDto,
} from './notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

// API notifications — 설정·구독(#28). 5번 알림 받기 · 18번 설정 · 22번 거부. 웹 빌드는 알림이 없다(구독은 앱만).
@ApiTags('notifications')
@ApiBearerAuth()
@Controller()
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('notification-prefs')
  @ApiOkResponse({ type: NotificationPrefsDto, description: '알림 5개 설정(없으면 기본값) + 내 기기 수' })
  prefs(@Req() req: AuthedRequest): Promise<NotificationPrefsDto> {
    return this.notifications.prefsOf(req.user.id);
  }

  @Put('notification-prefs')
  @ApiOkResponse({
    type: NotificationPrefsDto,
    description: '켜기·끄기·정시(요일 고정). 바뀐 종류의 대기 알림은 취소되고 다음 크론이 다시 채움',
  })
  async setPrefs(@Req() req: AuthedRequest, @Body() body: PutNotificationPrefsDto): Promise<NotificationPrefsDto> {
    if (new Set(body.prefs.map((p) => p.kind)).size !== body.prefs.length)
      throw apiError('VALIDATION', '같은 알림이 두 번 있어요');
    await this.notifications.setPrefs(req.user.id, body.prefs);
    return this.notifications.prefsOf(req.user.id);
  }

  @Put('push-subscriptions')
  @HttpCode(204)
  @ApiNoContentResponse({ description: '이 기기 Expo 푸시 토큰 등록(토큰 기준 멱등). 다른 계정이 쓰던 토큰은 그 계정이 탈퇴·막힘·30일 넘게 안 왔을 때만 옮김' })
  @ApiConflictResponse({ description: 'PUSH_TOKEN_TAKEN — 아직 쓰는 다른 계정의 기기(#124)' })
  async subscribe(@Req() req: AuthedRequest, @Body() body: PutPushSubscriptionDto): Promise<void> {
    await this.notifications.subscribe(req.user.id, body.token, body.platform);
  }

  @Delete('push-subscriptions')
  @HttpCode(204)
  @ApiQuery({ name: 'token', required: true })
  @ApiNoContentResponse({ description: '이 기기 구독 삭제(로그아웃·끄기). 내 구독일 때만 — 아니면 404' })
  async unsubscribe(@Req() req: AuthedRequest, @Query('token') token?: string): Promise<void> {
    if (!token) throw apiError('VALIDATION', 'token 이 필요해요');
    if (!(await this.notifications.unsubscribe(req.user.id, token))) throw apiError('NOT_FOUND');
  }

  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @Post('push-subscriptions/test')
  @HttpCode(200)
  @ApiOkResponse({ type: TestPushResultDto, description: '내 기기 전부에 테스트 알림 바로(큐 안 거침). 1분 5번' })
  test(@Req() req: AuthedRequest): Promise<TestPushResultDto> {
    return this.notifications.sendTest(req.user.id);
  }
}
