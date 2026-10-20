import type { ConfigService } from '@nestjs/config';
import { TokenService } from './token.service.js';

const DAY = 24 * 60 * 60;
const service = new TokenService({ get: () => 'x'.repeat(48) } as unknown as ConfigService<never, true>);

describe('TokenService', () => {
  const login = 1_800_000_000; // 구글 버튼 누른 시각

  it('발급한 토큰을 다시 읽으면 sub·tv·auth_time 이 그대로, 수명 30일', async () => {
    const token = await service.sign('user-1', 3, login, login);
    const claims = await service.verify(token);
    expect(claims).toEqual({ sub: 'user-1', tv: 3, authTime: login, exp: login + 30 * DAY });
  });

  it('다른 키로 서명한 토큰은 거절', async () => {
    const other = new TokenService({ get: () => 'y'.repeat(48) } as unknown as ConfigService<never, true>);
    const token = await other.sign('user-1', 0, login, login);
    await expect(service.verify(token)).rejects.toThrow();
  });

  it('만료가 7일보다 많이 남았으면 연장 안 함', async () => {
    const claims = { sub: 'u', tv: 0, authTime: login, exp: login + 30 * DAY };
    expect(await service.renewIfNeeded(claims, login + 10 * DAY)).toBeNull();
  });

  it('만료 7일 안이면 30일 새 토큰', async () => {
    const now = login + 25 * DAY;
    const renewed = await service.renewIfNeeded({ sub: 'u', tv: 0, authTime: login, exp: login + 30 * DAY }, now);
    expect((await service.verify(renewed!)).exp).toBe(now + 30 * DAY);
  });

  it('구글 로그인 90일을 넘겨서는 늘리지 않음', async () => {
    const now = login + 85 * DAY;
    const renewed = await service.renewIfNeeded({ sub: 'u', tv: 0, authTime: login, exp: login + 88 * DAY }, now);
    expect((await service.verify(renewed!)).exp).toBe(login + 90 * DAY);
    const last = { sub: 'u', tv: 0, authTime: login, exp: login + 90 * DAY };
    expect(await service.renewIfNeeded(last, login + 88 * DAY)).toBeNull();
  });
});
