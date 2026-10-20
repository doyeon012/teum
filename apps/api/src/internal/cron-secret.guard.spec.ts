import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { ExecutionContext } from '@nestjs/common';
import { CronSecretGuard, matches } from './cron-secret.guard.js';

const SECRET = 'a'.repeat(64);

function guard() {
  return new CronSecretGuard({ get: () => SECRET } as unknown as ConfigService<never, true>);
}

function ctx(header?: string) {
  return {
    switchToHttp: () => ({ getRequest: () => ({ header: () => header }) }),
  } as unknown as ExecutionContext;
}

describe('CronSecretGuard', () => {
  it('맞으면 통과', () => {
    expect(guard().canActivate(ctx(SECRET))).toBe(true);
  });

  it('없거나 틀리면 404 (있는 줄도 모르게)', () => {
    expect(() => guard().canActivate(ctx())).toThrow(NotFoundException);
    expect(() => guard().canActivate(ctx('b'.repeat(64)))).toThrow(NotFoundException);
  });

  it('길이가 달라도 던지지 않고 false', () => {
    expect(matches('short', SECRET)).toBe(false);
  });
});
