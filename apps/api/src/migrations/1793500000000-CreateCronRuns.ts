import { MigrationInterface, QueryRunner } from 'typeorm';

// 크론 실행 기록(#22 확정 크론이 처음 씀, 관리자 28번이 읽음).
export class CreateCronRuns1793500000000 implements MigrationInterface {
  name = 'CreateCronRuns1793500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "cron_runs" ("name" text NOT NULL, "last_run_at" TIMESTAMP WITH TIME ZONE NOT NULL, "last_ok" boolean NOT NULL, CONSTRAINT "pk_cron_runs" PRIMARY KEY ("name")); COMMENT ON COLUMN "cron_runs"."name" IS 'finalize_week · cleanup · dispatch'; COMMENT ON COLUMN "cron_runs"."last_ok" IS '실패해도 남긴다(false)'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "cron_runs"`);
  }
}
