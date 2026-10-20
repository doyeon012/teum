import { fileURLToPath } from 'node:url';
import type { DataSourceOptions } from 'typeorm';
import { TeumNamingStrategy } from './naming-strategy.js';

// 앱(Nest)과 마이그레이션 CLI가 같은 설정을 쓴다. dist에서 실행되므로 경로는 이 파일 기준 .js.
// URL.pathname 은 한글 경로(사이드프로젝트)를 %EC… 로 남겨 glob이 조용히 0개를 찾는다 → fileURLToPath.
const here = fileURLToPath(new URL('.', import.meta.url));

export function dbOptions(url: string): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    namingStrategy: new TeumNamingStrategy(),
    entities: [`${here}../**/*.entity.js`],
    migrations: [`${here}../migrations/*.js`],
    migrationsTableName: 'typeorm_migrations',
    synchronize: false, // 어디서든 끈다. 변경은 마이그레이션 파일로만 (ERD 이름 규칙)
    uuidExtension: 'pgcrypto', // PK 기본값 gen_random_uuid()
    extra: {
      max: 5, // 서버 1대 · 사용자 30명 이하
      connectionTimeoutMillis: 10_000, // Neon이 깨는 동안 기다림
      idleTimeoutMillis: 60_000, // 남는 연결을 쥐고 있지 않아 Neon이 잠들 수 있게 (#11에서 확인)
    },
  };
}
