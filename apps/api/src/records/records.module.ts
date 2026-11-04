import { Module } from '@nestjs/common';
import { ChallengesModule } from '../challenges/challenges.module.js';
import { WeeksModule } from '../weeks/weeks.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { RecordsController, TimerController, TodayController } from './records.controller.js';
import { RecordsService } from './records.service.js';
import { SyncService } from './sync.service.js';

// challenges 위(코드설계 2장). records 소유. /today 도 여기(진행 집계가 중심). 집계는 review/aggregate.ts 순수 함수.
@Module({
  imports: [WeeksModule, ChallengesModule, NotificationsModule],
  controllers: [RecordsController, TodayController, TimerController],
  providers: [RecordsService, SyncService],
  exports: [RecordsService],
})
export class RecordsModule {}
