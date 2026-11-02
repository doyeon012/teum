import { MigrationInterface, QueryRunner } from 'typeorm';

// 이번 주만 다른 일정(#30, 11-02). 하루 안 구간만(자정 넘는 건 두 날로 나눠 넣음).
export class CreateWeekExceptions1793700000000 implements MigrationInterface {
  name = 'CreateWeekExceptions1793700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "week_exceptions" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "on_date" date NOT NULL, "start_min" smallint NOT NULL, "end_min" smallint NOT NULL, "label" text NOT NULL, "removes" boolean NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "ck_week_exceptions_range" CHECK ("start_min" >= 0 AND "start_min" < "end_min" AND "end_min" <= 1440), CONSTRAINT "ck_week_exceptions_label" CHECK (char_length("label") BETWEEN 1 AND 20), CONSTRAINT "pk_week_exceptions" PRIMARY KEY ("id")); COMMENT ON COLUMN "week_exceptions"."removes" IS 'false 바빠요(틈 줄어듦) · true 비어요(틈 늘어남, 잠은 안 뺌)'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_week_exceptions_user_id_on_date" ON "week_exceptions" ("user_id", "on_date")`);
    await queryRunner.query(
      `ALTER TABLE "week_exceptions" ADD CONSTRAINT "fk_week_exceptions_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "week_exceptions" DROP CONSTRAINT "fk_week_exceptions_user_id"`);
    await queryRunner.query(`DROP INDEX "idx_week_exceptions_user_id_on_date"`);
    await queryRunner.query(`DROP TABLE "week_exceptions"`);
  }
}
