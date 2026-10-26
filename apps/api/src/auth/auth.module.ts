import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { GoogleVerifier } from './google-verifier.js';
import { LinkCodes } from './link-codes.js';
import { LoginEventsService } from './login-events.service.js';
import { RolesGuard } from './roles.guard.js';
import { TokenService } from './token.service.js';

// 공통 관심사: 구글 검증 · JWT · 전역 가드(로그인 → 역할). users 바로 위.
@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [
    GoogleVerifier,
    TokenService,
    AuthService,
    LoginEventsService,
    LinkCodes,
    { provide: APP_GUARD, useClass: AuthGuard }, // 기본은 로그인 필요, @Public() 만 예외
    { provide: APP_GUARD, useClass: RolesGuard }, // @Roles('admin') 아니면 404
  ],
  exports: [TokenService, LoginEventsService], // LoginEventsService: internal cleanup 이 쓴다
})
export class AuthModule {}
