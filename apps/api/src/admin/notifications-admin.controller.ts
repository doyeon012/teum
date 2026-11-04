import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Query, Req } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import type { AuthedRequest } from '../auth/auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { apiError } from '../common/errors.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AdminAction } from './admin-action.entity.js';
import { AdminCronsService } from './crons.service.js';
import {
  AdminNotificationActionDto,
  AdminNotificationsDto,
  AdminNotificationsQuery,
} from './notifications-admin.dto.js';

// 28 관리자 · 알림 큐(#29). 집계 모듈이라 읽기는 읽기 전용 SQL, 쓰기(다시 보내기·취소)는 notifications 서비스로 + admin_actions 같은 트랜잭션.
// 알림은 종류·시각만 — 기록 내용은 안 보인다.
@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/notifications')
export class AdminNotificationsController {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly notifications: NotificationsService,
    private readonly crons: AdminCronsService,
  ) {}

  @Get()
  @ApiOkResponse({ type: AdminNotificationsDto })
  @ApiNotFoundResponse({ description: '관리자가 아님' })
  async list(@Query() q: AdminNotificationsQuery): Promise<AdminNotificationsDto> {
    const status = q.status ?? 'pending';
    const now = new Date();
    const dayAgo = new Date(now.getTime() - 86_400_000);
    const [c] = (await this.db.query(
      `SELECT count(*) FILTER (WHERE status = 'sent' AND sent_at >= $1)::int AS sent,
              count(*) FILTER (WHERE status = 'pending')::int AS pending,
              count(*) FILTER (WHERE status = 'failed' AND created_at >= $1)::int AS failed
         FROM notifications`,
      [dayAgo],
    )) as { sent: number; pending: number; failed: number }[];
    const rows = (await this.db.query(
      `SELECT n.id, n.kind, n.send_at, n.expires_at, n.status, n.attempts, n.sent_at, n.last_error, u.nickname, u.deleted_at
         FROM notifications n JOIN users u ON u.id = n.user_id WHERE n.status = $1
        ORDER BY ${status === 'pending' ? 'n.send_at ASC' : 'n.created_at DESC'} LIMIT 100`,
      [status],
    )) as {
      id: string;
      kind: string;
      send_at: Date;
      expires_at: Date | null;
      status: string;
      attempts: number;
      sent_at: Date | null;
      last_error: string | null;
      nickname: string;
      deleted_at: Date | null;
    }[];
    return {
      cron: (await this.crons.list(now)).find((x) => x.name === 'dispatch') as AdminNotificationsDto['cron'],
      counts: c,
      items: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        nickname: r.deleted_at ? '나간 사람' : r.nickname,
        sendAt: r.send_at,
        expiresAt: r.expires_at,
        status: r.status,
        attempts: r.attempts,
        sentAt: r.sent_at,
        lastError: r.last_error,
        expired: !!r.expires_at && r.expires_at.getTime() <= now.getTime(),
      })),
    };
  }

  @Patch(':id')
  @HttpCode(204)
  @ApiNoContentResponse({
    description: '다시 보내기(실패·취소 → 대기, 시도 0) · 취소(대기·실패 → 취소). admin_actions 에 남김',
  })
  @ApiConflictResponse({ description: 'NOTIFICATION_EXPIRED — 만료 지난 알림은 다시 못 보냄' })
  async change(
    @Req() req: AuthedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: AdminNotificationActionDto,
  ): Promise<void> {
    await this.db.transaction(async (em) => {
      const r = await this.notifications.adminChange(em, id, body.action, new Date());
      if (!r) throw apiError('NOT_FOUND');
      await em.getRepository(AdminAction).insert({
        adminId: req.user.id,
        action: body.action === 'resend' ? 'resend_notification' : 'cancel_notification',
        targetType: 'notification',
        targetId: id,
        detail: r as object,
      });
    });
  }
}
