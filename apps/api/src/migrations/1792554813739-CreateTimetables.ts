import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTimetables1792554813739 implements MigrationInterface {
  name = 'CreateTimetables1792554813739';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "timetables" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "name" text NOT NULL, "is_default" boolean NOT NULL DEFAULT false, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "archived_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "pk_timetables" PRIMARY KEY ("id")); COMMENT ON COLUMN "timetables"."name" IS '평소, 시험 기간, 방학'; COMMENT ON COLUMN "timetables"."archived_at" IS '고치면 새 행, 옛 행은 보관'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_timetables_user_id" ON "timetables"  ("user_id") `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_timetables_default_user" ON "timetables"  ("user_id") WHERE "is_default" AND "archived_at" IS NULL`,
    );
    await queryRunner.query(
      `CREATE TABLE "timetable_blocks" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "timetable_id" uuid NOT NULL, "weekday" smallint NOT NULL, "start_min" smallint NOT NULL, "end_min" smallint NOT NULL, "kind" text NOT NULL, "label" text NOT NULL, CONSTRAINT "ck_timetable_blocks_kind" CHECK ("kind" IN ('sleep', 'meal', 'fixed')), CONSTRAINT "ck_timetable_blocks_range" CHECK ("start_min" >= 0 AND "start_min" < 1440 AND "end_min" > "start_min" AND "end_min" <= 2880 AND "end_min" - "start_min" <= 1440), CONSTRAINT "ck_timetable_blocks_weekday" CHECK ("weekday" BETWEEN 0 AND 6), CONSTRAINT "pk_timetable_blocks" PRIMARY KEY ("id")); COMMENT ON COLUMN "timetable_blocks"."weekday" IS '0=월…6=일'; COMMENT ON COLUMN "timetable_blocks"."start_min" IS '0~1439 (KST 분)'; COMMENT ON COLUMN "timetable_blocks"."end_min" IS 'start_min+1~2880, 자정 넘으면 다음 날 분 그대로'`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_timetable_blocks_timetable_id" ON "timetable_blocks"  ("timetable_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "timetables" ADD CONSTRAINT "fk_timetables_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "timetable_blocks" ADD CONSTRAINT "fk_timetable_blocks_timetable_id" FOREIGN KEY ("timetable_id") REFERENCES "timetables"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "timetable_blocks" DROP CONSTRAINT "fk_timetable_blocks_timetable_id"`);
    await queryRunner.query(`ALTER TABLE "timetables" DROP CONSTRAINT "fk_timetables_user_id"`);
    await queryRunner.query(`DROP INDEX "public"."idx_timetable_blocks_timetable_id"`);
    await queryRunner.query(`DROP TABLE "timetable_blocks"`);
    await queryRunner.query(`DROP INDEX "public"."uq_timetables_default_user"`);
    await queryRunner.query(`DROP INDEX "public"."idx_timetables_user_id"`);
    await queryRunner.query(`DROP TABLE "timetables"`);
  }
}
