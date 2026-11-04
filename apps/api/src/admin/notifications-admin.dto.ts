import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { CronStatusDto } from './admin.dto.js';

export const ADMIN_NOTIF_STATUSES = ['pending', 'failed', 'sent', 'canceled'] as const;

export class AdminNotificationsQuery {
  @ApiPropertyOptional({ enum: ADMIN_NOTIF_STATUSES, default: 'pending' })
  @IsOptional()
  @IsIn(ADMIN_NOTIF_STATUSES)
  status?: (typeof ADMIN_NOTIF_STATUSES)[number];
}

export class AdminNotificationDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'sunday_review' }) kind: string;
  @ApiProperty({ description: '닉네임(탈퇴면 나간 사람)' }) nickname: string;
  @ApiProperty({ type: String, format: 'date-time' }) sendAt: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) expiresAt: Date | null;
  @ApiProperty() status: string;
  @ApiProperty() attempts: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) sentAt: Date | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: '마지막 실패 이유(DeviceNotRegistered·no_device·expired…)',
  })
  lastError: string | null;
  @ApiProperty({ description: '만료 지남 — 다시 보내기 못 함' }) expired: boolean;
}

export class AdminNotificationCountsDto {
  @ApiProperty({ description: '최근 24시간 보냄' }) sent: number;
  @ApiProperty({ description: '지금 대기' }) pending: number;
  @ApiProperty({ description: '최근 24시간 실패' }) failed: number;
}

export class AdminNotificationsDto {
  @ApiProperty({ type: CronStatusDto, description: '발송 크론(매시) — 2시간 넘게 안 돌았거나 실패면 경고' })
  cron: CronStatusDto;
  @ApiProperty({ type: AdminNotificationCountsDto }) counts: AdminNotificationCountsDto;
  @ApiProperty({
    type: [AdminNotificationDto],
    description: '그 상태의 최근 100개(대기는 보낼 시각 순, 나머지는 최근 순)',
  })
  items: AdminNotificationDto[];
}

export class AdminNotificationActionDto {
  @ApiProperty({ enum: ['resend', 'cancel'] }) @IsIn(['resend', 'cancel']) action: 'resend' | 'cancel';
}
