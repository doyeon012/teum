import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CronSecretGuard } from './cron-secret.guard.js';
import { InternalController } from './internal.controller.js';

// 크론 진입점. 각 모듈 서비스를 순서대로 부르기만 한다. cron_runs 는 알림 이슈에서 여기에.
@Module({ imports: [AuthModule], controllers: [InternalController], providers: [CronSecretGuard] })
export class InternalModule {}
