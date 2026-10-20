import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { RateLimitGuard } from './common/rate-limit.guard.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthGuard } from './auth/auth.guard.js';
import { AuthService } from './auth/auth.service.js';
import { GoogleVerifier } from './auth/google-verifier.js';
import { TokenService } from './auth/token.service.js';
import { validateEnv } from './config/env.js';
import { DbModule } from './db/db.module.js';
import { HealthController } from './health/health.controller.js';
import { InternalController } from './internal/internal.controller.js';
import { MeController } from './me/me.controller.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // IP 당 1분 60회. 무료 서버를 새로고침·스크립트로 괴롭히는 걸 막는 선. 로그인은 컨트롤러에서 더 좁힘
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    DbModule,
  ],
  controllers: [HealthController, InternalController, AuthController, MeController],
  providers: [
    GoogleVerifier,
    TokenService,
    AuthService,
    { provide: APP_GUARD, useClass: RateLimitGuard }, // 먼저 횟수 → 그다음 로그인
    { provide: APP_GUARD, useClass: AuthGuard }, // 기본은 로그인 필요, @Public() 만 예외
  ],
})
export class AppModule {}
