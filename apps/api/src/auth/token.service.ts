import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { jwtVerify, SignJWT } from 'jose';
import type { Env } from '../config/env.js';

const DAY = 24 * 60 * 60;
const LIFETIME = 30 * DAY; // API 1-1: 수명 30일
const RENEW_WITHIN = 7 * DAY; // 만료 7일 안이면 X-New-Token
export const MAX_SINCE_LOGIN = 90 * DAY; // 구글 로그인한 날부터 90일까지만 연장

export type TokenClaims = { sub: string; tv: number; authTime: number; exp: number };

@Injectable()
export class TokenService {
  private readonly key: Uint8Array;

  constructor(config: ConfigService<Env, true>) {
    this.key = new TextEncoder().encode(config.get('JWT_SECRET', { infer: true }));
  }

  // authTime: 구글 버튼을 누른 시각(초). 연장해도 그대로 들고 간다.
  async sign(userId: string, tokenVersion: number, authTime: number, now = nowSec()): Promise<string> {
    const exp = Math.min(now + LIFETIME, authTime + MAX_SINCE_LOGIN);
    return new SignJWT({ tv: tokenVersion, auth_time: authTime })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuedAt(now)
      .setExpirationTime(exp)
      .sign(this.key);
  }

  async verify(token: string): Promise<TokenClaims> {
    const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
    if (!payload.sub || typeof payload.tv !== 'number' || typeof payload.auth_time !== 'number' || !payload.exp) {
      throw new Error('형식이 다른 토큰');
    }
    return { sub: payload.sub, tv: payload.tv, authTime: payload.auth_time, exp: payload.exp };
  }

  // 만료 7일 안이면 새 토큰. 90일 상한 때문에 더 늘릴 수 없으면 null.
  async renewIfNeeded(claims: TokenClaims, now = nowSec()): Promise<string | null> {
    if (claims.exp - now > RENEW_WITHIN) return null;
    const nextExp = Math.min(now + LIFETIME, claims.authTime + MAX_SINCE_LOGIN);
    if (nextExp <= claims.exp) return null;
    return this.sign(claims.sub, claims.tv, claims.authTime, now);
  }
}

export function nowSec(): number {
  return Math.floor(Date.now() / 1000);
}
