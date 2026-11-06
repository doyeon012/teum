import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Request, Response } from 'express';
import { DataSource } from 'typeorm';
import { apiError } from '../common/errors.js';
import { kstDate } from '../common/kst.js';
import { User } from '../users/user.entity.js';
import { IS_PUBLIC } from './public.decorator.js';
import { TokenService } from './token.service.js';

export type AuthedRequest = Request & { user: User; authTime?: number }; // authTime: 이 토큰의 구글 로그인 시각(초) — 앱 연결 코드가 이어받음

// 전역 가드(API 1-1). 요청마다 users 행 1개를 읽어 탈퇴·막힘·token_version 을 바로 반영한다.
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const http = context.switchToHttp();
    const req = http.getRequest<AuthedRequest>();
    const header = req.header('authorization') ?? '';
    const raw = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!raw) throw unauthenticated();

    let claims;
    try {
      claims = await this.tokens.verify(raw);
    } catch {
      throw unauthenticated();
    }

    const repo = this.db.getRepository(User);
    const user = await repo.findOneBy({ id: claims.sub });
    if (!user || user.deletedAt || user.tokenVersion !== claims.tv) throw unauthenticated();
    if (user.disabledAt) throw apiError('LOGIN_BLOCKED');

    const now = new Date();
    if (!user.lastSeenAt || kstDate(user.lastSeenAt) !== kstDate(now)) {
      await repo.update(user.id, { lastSeenAt: now });
      user.lastSeenAt = now;
    }

    const renewed = await this.tokens.renewIfNeeded(claims);
    if (renewed) http.getResponse<Response>().setHeader('X-New-Token', renewed);

    req.user = user;
    req.authTime = claims.authTime;
    return true;
  }
}

function unauthenticated() {
  return apiError('UNAUTHENTICATED');
}
