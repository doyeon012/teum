import { Column, Entity, PrimaryColumn } from 'typeorm';

// docs/ERD.md cron_runs — 크론마다 1행. 돌 때마다 덮어쓴다. "할 게 없음"과 "크론이 죽음"을 관리자 28번이 구분하는 근거.
@Entity('cron_runs')
export class CronRun {
  @PrimaryColumn({ type: 'text', comment: 'finalize_week · cleanup · dispatch' })
  name: string;

  @Column({ type: 'timestamptz' })
  lastRunAt: Date;

  @Column({ type: 'boolean', comment: '실패해도 남긴다(false)' })
  lastOk: boolean;
}
