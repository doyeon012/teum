// 서버가 켜질 때 한 번 검사한다. 하나라도 빠지면 첫 요청이 아니라 시작에서 바로 멈춘다.
export type Env = {
  DATABASE_URL: string;
  PORT: number;
  WEB_ORIGIN: string;
  CRON_SECRET: string;
  JWT_SECRET: string;
  GOOGLE_CLIENT_IDS: string[];
};

const REQUIRED = ['DATABASE_URL', 'PORT', 'WEB_ORIGIN', 'CRON_SECRET', 'JWT_SECRET', 'GOOGLE_CLIENT_IDS'] as const;

export function validateEnv(raw: Record<string, unknown>): Env {
  const missing = REQUIRED.filter((k) => typeof raw[k] !== 'string' || raw[k] === '');
  if (missing.length) {
    throw new Error(`환경 변수가 없습니다: ${missing.join(', ')} (apps/api/.env.example 참고)`);
  }
  const port = Number(raw.PORT);
  if (!Number.isInteger(port) || port <= 0) throw new Error(`PORT가 숫자가 아닙니다: ${String(raw.PORT)}`);
  const jwtSecret = String(raw.JWT_SECRET);
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET이 너무 짧습니다 (32자 이상, openssl rand -base64 48)');
  const clientIds = String(raw.GOOGLE_CLIENT_IDS)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    DATABASE_URL: String(raw.DATABASE_URL),
    PORT: port,
    WEB_ORIGIN: String(raw.WEB_ORIGIN),
    CRON_SECRET: String(raw.CRON_SECRET),
    JWT_SECRET: jwtSecret,
    GOOGLE_CLIENT_IDS: clientIds,
  };
}
