import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

// cron_runs 쓰기는 여기 하나(코드설계 7장 recordRun). 기록이 실패해도 크론 결과는 그대로 — 로그만.
@Injectable()
export class CronRunsService {
  private readonly log = new Logger(CronRunsService.name);

  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async record(name: string, ok: boolean, at = new Date()): Promise<void> {
    try {
      await this.db.query(
        `INSERT INTO cron_runs (name, last_run_at, last_ok) VALUES ($1, $2, $3)
         ON CONFLICT (name) DO UPDATE SET last_run_at = EXCLUDED.last_run_at, last_ok = EXCLUDED.last_ok`,
        [name, at, ok],
      );
    } catch (e) {
      this.log.warn(`cron_runs ${name} failed: ${(e as Error).message}`);
    }
  }
}
