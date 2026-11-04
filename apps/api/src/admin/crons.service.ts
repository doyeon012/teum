import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { CronStatusDto } from './admin.dto.js';

// 보는 크론. 확정·정리는 주 1회(월 12:05 · 12:10) — 한 주 + 하루 여유, 알림 발송은 매시(#29) — 2시간 안
const CRONS = ['finalize_week', 'cleanup', 'dispatch'] as const;
const STALE_MS: Record<(typeof CRONS)[number], number> = {
  finalize_week: 8 * 86_400_000,
  cleanup: 8 * 86_400_000,
  dispatch: 2 * 3_600_000,
};

// 26번 위 크론 카드(28번을 ③로 미뤄서 여기로, 10-26). cron_runs 는 internal 소유 — 집계 모듈 읽기 전용 SQL.
@Injectable()
export class AdminCronsService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async list(now = new Date()): Promise<CronStatusDto[]> {
    const rows = (await this.db.query(`SELECT name, last_run_at, last_ok FROM cron_runs WHERE name = ANY($1)`, [
      CRONS,
    ])) as {
      name: string;
      last_run_at: Date;
      last_ok: boolean;
    }[];
    return CRONS.map((name) => {
      const r = rows.find((x) => x.name === name);
      if (!r) return { name, lastRunAt: null, lastOk: null, warn: true }; // 한 번도 안 돎 = cron-job.org 등록 빠짐
      return {
        name,
        lastRunAt: r.last_run_at,
        lastOk: r.last_ok,
        warn: !r.last_ok || now.getTime() - r.last_run_at.getTime() > STALE_MS[name],
      };
    });
  }
}
