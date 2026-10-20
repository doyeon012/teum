import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { apiError } from './api-error.js';

// @nestjs/throttler 의 기본 429 응답을 API 1-3 에러 형식으로 바꾼다.
// IP 기준(Render 뒤라 setup.ts 에서 trust proxy). 메모리 저장소 — 서버 1대라 충분.
@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  protected override async throwThrottlingException(): Promise<void> {
    throw apiError(429, 'RATE_LIMITED', '요청이 너무 많아요. 잠시 뒤 다시 해 주세요');
  }
}
