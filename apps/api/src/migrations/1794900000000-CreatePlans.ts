import { MigrationInterface, QueryRunner } from 'typeorm';

// 틈 계획(#207, 12-04). 그 요일 하루 안 구간. week_start null = 매주, 날짜 = 그 주만.
export class CreatePlans1794900000000 implements MigrationInterface {
  name = 'CreatePlans1794900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "plans" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "challenge_id" uuid NOT NULL, "weekday" smallint NOT NULL, "start_min" smallint NOT NULL, "end_min" smallint NOT NULL, "week_start" date, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "ck_plans_weekday" CHECK ("weekday" BETWEEN 0 AND 6), CONSTRAINT "ck_plans_range" CHECK ("start_min" >= 0 AND "start_min" < "end_min" AND "end_min" <= 1440), CONSTRAINT "pk_plans" PRIMARY KEY ("id")); COMMENT ON COLUMN "plans"."weekday" IS '0=월 … 6=일'; COMMENT ON COLUMN "plans"."week_start" IS 'null = 매주 · 날짜 = 그 주(KST 월요일)만'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_plans_user_id_week_start" ON "plans" ("user_id", "week_start")`);
    await queryRunner.query(
      `ALTER TABLE "plans" ADD CONSTRAINT "fk_plans_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "plans" ADD CONSTRAINT "fk_plans_challenge_id" FOREIGN KEY ("challenge_id") REFERENCES "challenges"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "plans" DROP CONSTRAINT "fk_plans_challenge_id"`);
    await queryRunner.query(`ALTER TABLE "plans" DROP CONSTRAINT "fk_plans_user_id"`);
    await queryRunner.query(`DROP INDEX "idx_plans_user_id_week_start"`);
    await queryRunner.query(`DROP TABLE "plans"`);
  }
}
