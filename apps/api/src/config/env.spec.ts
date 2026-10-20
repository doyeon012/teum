import { validateEnv } from './env.js';

describe('validateEnv', () => {
  const ok = {
    DATABASE_URL: 'postgresql://x',
    PORT: '4000',
    WEB_ORIGIN: 'http://localhost:8081',
    CRON_SECRET: 'x',
    JWT_SECRET: 'x'.repeat(32),
    GOOGLE_CLIENT_IDS: 'a.apps.googleusercontent.com, b.apps.googleusercontent.com',
  };

  it('다 있으면 통과, PORT는 숫자로, 클라이언트 ID는 배열로', () => {
    expect(validateEnv(ok)).toEqual({
      ...ok,
      PORT: 4000,
      GOOGLE_CLIENT_IDS: ['a.apps.googleusercontent.com', 'b.apps.googleusercontent.com'],
    });
  });

  it('하나라도 없으면 시작에서 멈춘다', () => {
    expect(() => validateEnv({ ...ok, DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
    expect(() => validateEnv({ PORT: '4000' })).toThrow(
      /DATABASE_URL, WEB_ORIGIN, CRON_SECRET, JWT_SECRET, GOOGLE_CLIENT_IDS/,
    );
  });

  it('PORT가 숫자가 아니면 멈춘다', () => {
    expect(() => validateEnv({ ...ok, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('JWT_SECRET이 짧으면 멈춘다', () => {
    expect(() => validateEnv({ ...ok, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });
});
