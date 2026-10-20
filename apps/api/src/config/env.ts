// 서버가 켜질 때 한 번 검사한다. 하나라도 빠지면 첫 요청이 아니라 시작에서 바로 멈춘다.
export type Env = {
  DATABASE_URL: string;
  PORT: number;
  WEB_ORIGIN: string;
  CRON_SECRET: string;
};

const REQUIRED = ['DATABASE_URL', 'PORT', 'WEB_ORIGIN', 'CRON_SECRET'] as const;

export function validateEnv(raw: Record<string, unknown>): Env {
  const missing = REQUIRED.filter((k) => typeof raw[k] !== 'string' || raw[k] === '');
  if (missing.length) {
    throw new Error(`환경 변수가 없습니다: ${missing.join(', ')} (apps/api/.env.example 참고)`);
  }
  const port = Number(raw.PORT);
  if (!Number.isInteger(port) || port <= 0) throw new Error(`PORT가 숫자가 아닙니다: ${String(raw.PORT)}`);
  return {
    DATABASE_URL: String(raw.DATABASE_URL),
    PORT: port,
    WEB_ORIGIN: String(raw.WEB_ORIGIN),
    CRON_SECRET: String(raw.CRON_SECRET),
  };
}
