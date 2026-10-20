import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { Env } from '../config/env.js';
import { dbOptions } from './options.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      // 서버가 켜질 때 남은 마이그레이션을 돌린다(10-20: GitHub Actions 잠김 → migrate.yml 대신).
      // 배포 중 옛 서버와 겹치므로 마이그레이션은 '추가만'(인프라 4장).
      useFactory: (config: ConfigService<Env, true>) => ({
        ...dbOptions(config.get('DATABASE_URL', { infer: true })),
        migrationsRun: true,
      }),
    }),
  ],
})
export class DbModule {}
