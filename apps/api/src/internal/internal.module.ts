import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ReviewModule } from '../review/review.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { RecordsModule } from '../records/records.module.js';
import { CronRunsService } from './cron-runs.service.js';
import { CronSecretGuard } from './cron-secret.guard.js';
import { InternalController } from './internal.controller.js';

// 크론 진입점. 각 모듈 서비스를 순서대로 부르기만 한다. cron_runs 소유(CronRunsService).
@Module({
  imports: [AuthModule, ReviewModule, NotificationsModule, RecordsModule],
  controllers: [InternalController],
  providers: [CronSecretGuard, CronRunsService],
})
export class InternalModule {}
