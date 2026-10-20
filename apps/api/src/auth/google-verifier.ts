import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Env } from '../config/env.js';

export type GoogleProfile = { sub: string; email: string | null; name: string | null };

// 구글 ID 토큰을 구글 공개키로 검증한다. aud 는 우리 클라이언트 ID(웹·iOS·안드로이드) 중 하나여야 한다.
// 공개키는 jose 가 받아서 캐시한다. 테스트에서는 이 클래스를 통째로 바꿔 끼운다.
@Injectable()
export class GoogleVerifier {
  private readonly jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

  constructor(private readonly config: ConfigService<Env, true>) {}

  async verify(idToken: string): Promise<GoogleProfile> {
    const { payload } = await jwtVerify(idToken, this.jwks, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: this.config.get('GOOGLE_CLIENT_IDS', { infer: true }),
    });
    if (!payload.sub) throw new Error('sub 없음');
    if (payload.email && payload.email_verified !== true) throw new Error('이메일 미확인');
    return {
      sub: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : null,
      name: typeof payload.name === 'string' ? payload.name : null,
    };
  }
}
