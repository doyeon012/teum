import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AdminModule } from './admin/admin.module.js';
import { BattlesModule } from './battles/battles.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { ChallengesModule } from './challenges/challenges.module.js';
import { AuthModule } from './auth/auth.module.js';
import { loggerParams } from './common/logger.js';
import { RateLimitGuard } from './common/rate-limit.guard.js';
import { validateEnv } from './config/env.js';
import { DbModule } from './db/db.module.js';
import { GroupsModule } from './groups/groups.module.js';
import { HealthModule } from './health/health.module.js';
import { InternalModule } from './internal/internal.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { MonthlyGoalsModule } from './monthly-goals/monthly-goals.module.js';
import { RankingsModule } from './rankings/rankings.module.js';
import { RecordsModule } from './records/records.module.js';
import { ReviewModule } from './review/review.module.js';
import { TimetablesModule } from './timetables/timetables.module.js';
import { UsersModule } from './users/users.module.js';
import { WeeksModule } from './weeks/weeks.module.js';

// 모듈 imports 만. 의존 방향은 docs/코드설계.md 2장 표 (위가 아래를 부른다).
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    LoggerModule.forRoot(loggerParams(process.env.NODE_ENV)),
    // IP 당 1분 60회. 무료 서버를 새로고침·스크립트로 괴롭히는 걸 막는 선. 로그인은 컨트롤러에서 더 좁힘
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    DbModule,
    UsersModule,
    AuthModule,
    TimetablesModule,
    CategoriesModule,
    WeeksModule,
    MonthlyGoalsModule,
    ChallengesModule,
    NotificationsModule,
    RecordsModule,
    GroupsModule,
    BattlesModule,
    ReviewModule,
    RankingsModule,
    HealthModule,
    InternalModule,
    AdminModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: RateLimitGuard }, // 먼저 횟수 → (AuthModule) 로그인 → 역할
  ],
})
export class AppModule {}
