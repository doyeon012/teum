import { validateEnv } from './env.js';

describe('validateEnv', () => {
  const ok = { DATABASE_URL: 'postgresql://x', PORT: '4000', WEB_ORIGIN: 'http://localhost:8081', CRON_SECRET: 'x' };

  it('다 있으면 통과, PORT는 숫자로', () => {
    expect(validateEnv(ok)).toEqual({ ...ok, PORT: 4000 });
  });

  it('하나라도 없으면 시작에서 멈춘다', () => {
    expect(() => validateEnv({ ...ok, DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
    expect(() => validateEnv({ PORT: '4000' })).toThrow(/DATABASE_URL, WEB_ORIGIN, CRON_SECRET/);
  });

  it('PORT가 숫자가 아니면 멈춘다', () => {
    expect(() => validateEnv({ ...ok, PORT: 'abc' })).toThrow(/PORT/);
  });
});
