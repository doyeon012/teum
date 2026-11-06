import { validateEnv } from './env.js';

describe('validateEnv', () => {
  const ok = {
    DATABASE_URL: 'postgresql://x',
    PORT: '4000',
    WEB_ORIGIN: 'http://localhost:8081',
    CRON_SECRET: 'c'.repeat(64),
    JWT_SECRET: 'x'.repeat(32),
    GOOGLE_CLIENT_IDS: 'a.apps.googleusercontent.com, b.apps.googleusercontent.com',
  };

  it('다 있으면 통과, PORT는 숫자로, 클라이언트 ID는 배열로', () => {
    expect(validateEnv(ok)).toEqual({
      ...ok,
      PORT: 4000,
      GOOGLE_CLIENT_IDS: ['a.apps.googleusercontent.com', 'b.apps.googleusercontent.com'],
      EXPO_ACCESS_TOKEN: null,
    });
    expect(validateEnv({ ...ok, EXPO_ACCESS_TOKEN: 'e' }).EXPO_ACCESS_TOKEN).toBe('e');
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

  it('운영에서 예시 값(change-me…)이면 멈춘다, 로컬은 그대로', () => {
    const example = {
      ...ok,
      JWT_SECRET: 'change-me-local-jwt-secret-at-least-32-characters',
      CRON_SECRET: 'change-me-local-cron-secret',
    };
    expect(() => validateEnv(example)).not.toThrow();
    expect(() => validateEnv({ ...example, NODE_ENV: 'production' })).toThrow(/JWT_SECRET/);
    expect(() => validateEnv({ ...ok, CRON_SECRET: 'change-me-local-cron-secret', NODE_ENV: 'production' })).toThrow(
      /CRON_SECRET/,
    );
    expect(() => validateEnv({ ...ok, NODE_ENV: 'production' })).not.toThrow();
  });

  it('운영에서 CRON_SECRET이 32자 미만이면 멈춘다, 로컬은 그대로(#87)', () => {
    expect(() => validateEnv({ ...ok, CRON_SECRET: 'short-secret' })).not.toThrow();
    expect(() => validateEnv({ ...ok, CRON_SECRET: 'short-secret', NODE_ENV: 'production' })).toThrow(/CRON_SECRET이 너무 짧/);
    expect(() => validateEnv({ ...ok, CRON_SECRET: 'a'.repeat(32), NODE_ENV: 'production' })).not.toThrow();
  });

  it('운영 DB 는 TLS 만 — sslmode 없으면 verify-full 을 붙이고, 끄는 값이면 멈춘다(#124)', () => {
    const prod = { ...ok, NODE_ENV: 'production' };
    expect(validateEnv({ ...prod, DATABASE_URL: 'postgresql://u:p@h/db' }).DATABASE_URL).toBe(
      'postgresql://u:p@h/db?sslmode=verify-full',
    );
    expect(validateEnv({ ...prod, DATABASE_URL: 'postgresql://u:p@h/db?a=1' }).DATABASE_URL).toBe(
      'postgresql://u:p@h/db?a=1&sslmode=verify-full',
    );
    expect(validateEnv({ ...prod, DATABASE_URL: 'postgresql://u:p@h/db?sslmode=require' }).DATABASE_URL).toContain(
      'sslmode=require',
    );
    expect(() => validateEnv({ ...prod, DATABASE_URL: 'postgresql://u:p@h/db?sslmode=disable' })).toThrow(
      /sslmode=disable/,
    );
    expect(() => validateEnv({ ...prod, DATABASE_URL: 'postgresql://u:p@h/db?sslmode=prefer' })).toThrow(/TLS/);
    expect(
      validateEnv({ ...ok, DATABASE_URL: 'postgresql://teum:teum@localhost:5433/teum' }).DATABASE_URL,
    ).not.toContain('sslmode'); // 로컬 그대로
  });
});
