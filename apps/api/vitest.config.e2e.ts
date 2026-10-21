import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// e2e 는 진짜 Postgres(Docker 안 teum_test)로 돌린다. 준비는 scripts/prepare-test-db.mjs
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    fileParallelism: false, // 파일마다 TRUNCATE 하므로 같은 DB 를 동시에 쓰면 서로 지운다 (10-20 실측)
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://teum:teum@localhost:5433/teum_test',
      PORT: '4000',
      WEB_ORIGIN: 'http://localhost:8081',
      CRON_SECRET: 'e2e-cron-secret',
      JWT_SECRET: 'e2e-jwt-secret-e2e-jwt-secret-e2e-jwt',
      GOOGLE_CLIENT_IDS: 'e2e-client.apps.googleusercontent.com',
    },
  },
});
