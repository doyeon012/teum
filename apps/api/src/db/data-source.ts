import { DataSource } from 'typeorm';
import { dbOptions } from './options.js';

// 마이그레이션 CLI 전용 진입점: npm run migration:* (빌드 후 dist/db/data-source.js 로 실행)
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL이 없습니다 (apps/api/.env)');

export default new DataSource(dbOptions(url));
