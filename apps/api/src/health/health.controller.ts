import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiPropertyOptional, ApiQuery, ApiTags } from '@nestjs/swagger';
import { apiError } from '../common/errors.js';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator.js';

export class HealthDto {
  @ApiProperty({ example: true })
  ok: boolean;

  @ApiProperty({ example: 'a1b2c3d', description: '배포된 커밋 SHA (로컬은 dev)' })
  version: string;

  @ApiPropertyOptional({ example: 'ok', description: '?db=1 일 때만' })
  db?: 'ok';
}

const DB_CHECK_CACHE_MS = 30_000;

// 앱을 열 때 먼저 던져 Render를 깨운다. 기본은 DB를 건드리지 않는다(10분마다 깨우기가 Neon까지 깨우지 않게, 인프라 4장).
@ApiTags('system')
@Public()
@SkipThrottle() // 깨우기 크론·앱 첫 호출. 비용이 거의 없어 제한 밖
@Controller('health')
export class HealthController {
  // ?db=1 은 로그인·횟수 제한 밖이라, 누가 계속 불러도 Neon 을 30초에 한 번만 깨우게 결과를 잠깐 들고 있는다(보안 점검 #90, 11-02)
  private dbOkUntil = 0;

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  @Get()
  @ApiQuery({ name: 'db', required: false, description: '1이면 DB에 SELECT 1' })
  @ApiOkResponse({ type: HealthDto })
  async get(@Query('db') db?: string): Promise<HealthDto> {
    const base: HealthDto = { ok: true, version: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? 'dev' };
    if (db !== '1') return base;
    if (Date.now() < this.dbOkUntil) return { ...base, db: 'ok' };
    try {
      await this.dataSource.query('SELECT 1');
      this.dbOkUntil = Date.now() + DB_CHECK_CACHE_MS;
      return { ...base, db: 'ok' };
    } catch {
      throw apiError('DB_UNAVAILABLE');
    }
  }
}
