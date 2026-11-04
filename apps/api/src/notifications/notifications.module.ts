import { Module } from '@nestjs/common';
import { WeeksModule } from '../weeks/weeks.module.js';
import { NotificationsService } from './notifications.service.js';
import { NotificationsController } from './notifications.controller.js';
import { PushService } from './push.js';

// records 아래(타이머 시작이 예약을 부름, 코드설계 2장), weeks 위(월요일 틈 문구). 설정·구독 API(#28)도 여기.
@Module({
  imports: [WeeksModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, PushService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
