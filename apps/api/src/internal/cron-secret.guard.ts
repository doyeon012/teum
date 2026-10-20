import { timingSafeEqual } from 'node:crypto';
import { type CanActivate, type ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { Env } from '../config/env.js';

// /v1/internal/* 는 크론(cron-job.org · GitHub Actions)만 부른다. 틀리면 있는 줄도 모르게 404 (API 1장).
@Injectable()
export class CronSecretGuard implements CanActivate {
  constructor(private readonly config: ConfigService<Env, true>) {}

  canActivate(context: ExecutionContext): boolean {
    const header = context.switchToHttp().getRequest<Request>().header('x-cron-secret') ?? '';
    if (!matches(header, this.config.get('CRON_SECRET', { infer: true }))) throw new NotFoundException();
    return true;
  }
}

// 길이가 다르면 timingSafeEqual 이 던지므로 먼저 거른다. 길이는 비밀이 아니다(64자 hex 고정).
export function matches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
