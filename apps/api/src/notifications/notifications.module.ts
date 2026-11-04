import { Module } from '@nestjs/common';
import { WeeksModule } from '../weeks/weeks.module.js';
import { NotificationsService } from './notifications.service.js';
import { PushService } from './push.js';

// records 아래(타이머 시작이 예약을 부름, 코드설계 2장), weeks 위(월요일 틈 문구). 설정·구독 API 는 #28.
@Module({ imports: [WeeksModule], providers: [NotificationsService, PushService], exports: [NotificationsService] })
export class NotificationsModule {}
