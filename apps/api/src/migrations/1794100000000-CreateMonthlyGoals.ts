import { MigrationInterface, QueryRunner } from 'typeorm';

// 월간 목표(#37, 11-03) — monthly_goals + member_periods.monthly_goal_id(지우면 null). generate 결과에서 이 줄만 남김:
// 손으로 쓴 복합 FK·CHECK 를 DROP 하자는 줄과 다른 표 COMMENT 줄은 버림(코드설계 2-6).
export class CreateMonthlyGoals1794100000000 implements MigrationInterface {
  name = 'CreateMonthlyGoals1794100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "monthly_goals" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "month" date NOT NULL, "sentence" text NOT NULL, "target" integer, "unit" text, "category_id" uuid, "done_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "ck_monthly_goals_month" CHECK (EXTRACT(DAY FROM "month") = 1), CONSTRAINT "ck_monthly_goals_target" CHECK (("target" IS NULL AND "unit" IS NULL) OR ("target" > 0 AND "unit" IS NOT NULL)), CONSTRAINT "ck_monthly_goals_unit" CHECK ("unit" IS NULL OR "unit" IN ('minutes', 'count')), CONSTRAINT "ck_monthly_goals_sentence" CHECK (char_length("sentence") BETWEEN 1 AND 60), CONSTRAINT "pk_monthly_goals" PRIMARY KEY ("id")); COMMENT ON COLUMN "monthly_goals"."month" IS '그 달 1일'; COMMENT ON COLUMN "monthly_goals"."target" IS '선택 — 분(minutes) 또는 회(count)'; COMMENT ON COLUMN "monthly_goals"."unit" IS 'minutes · count · null(숫자 없음)'; COMMENT ON COLUMN "monthly_goals"."done_at" IS '사용자가 ''끝냈어요'' 누른 시각'`);
    await queryRunner.query(`CREATE INDEX "idx_monthly_goals_user_id_month" ON "monthly_goals"  ("user_id", "month") `);
    await queryRunner.query(`ALTER TABLE "member_periods" ADD "monthly_goal_id" uuid`);
    await queryRunner.query(`COMMENT ON COLUMN "member_periods"."monthly_goal_id" IS '월 목표 연결(개인, #37) — 그 기간이 속한 달의 내 목표'`);
    await queryRunner.query(`ALTER TABLE "monthly_goals" ADD CONSTRAINT "fk_monthly_goals_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "monthly_goals" ADD CONSTRAINT "fk_monthly_goals_category_id" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "member_periods" ADD CONSTRAINT "fk_member_periods_monthly_goal_id" FOREIGN KEY ("monthly_goal_id") REFERENCES "monthly_goals"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "member_periods" DROP CONSTRAINT "fk_member_periods_monthly_goal_id"`);
    await queryRunner.query(`ALTER TABLE "member_periods" DROP COLUMN "monthly_goal_id"`);
    await queryRunner.query(`DROP TABLE "monthly_goals"`);
  }
}
