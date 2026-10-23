import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUserWeeks1792744379816 implements MigrationInterface {
  name = 'CreateUserWeeks1792744379816';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "user_weeks" ("user_id" uuid NOT NULL, "week_start" date NOT NULL, "timetable_id" uuid NOT NULL, "meals_as_gap" boolean NOT NULL DEFAULT false, "is_rest" boolean NOT NULL DEFAULT false, "adjust_dismissed" boolean NOT NULL DEFAULT false, "reviewed_at" TIMESTAMP WITH TIME ZONE, "gap_minutes" integer NOT NULL, "filled_minutes" integer, "streak" integer, "finalized_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "pk_user_weeks" PRIMARY KEY ("user_id", "week_start")); COMMENT ON COLUMN "user_weeks"."week_start" IS 'KST 월요일'; COMMENT ON COLUMN "user_weeks"."timetable_id" IS '그 주에 쓴 시간표 — 시간표를 고쳐도 이번 주는 그대로'; COMMENT ON COLUMN "user_weeks"."meals_as_gap" IS '그 주 틈을 계산할 때 쓴 식사 설정 — 나중에 바꿔도 이번 주 숫자가 안 어긋나게(리뷰 10-23)'; COMMENT ON COLUMN "user_weeks"."is_rest" IS '쉬어가기 — 여기 한 곳만'; COMMENT ON COLUMN "user_weeks"."adjust_dismissed" IS '조정 제안 ''그대로'''; COMMENT ON COLUMN "user_weeks"."gap_minutes" IS '그 주 틈 — 주 행 만들 때 계산, 확정 전엔 예외 바꿀 때 다시, 월 12:00 확정'; COMMENT ON COLUMN "user_weeks"."filled_minutes" IS '확정 채운 시간 (틈을 넘으면 틈까지) — 채움률 순위'; COMMENT ON COLUMN "user_weeks"."streak" IS '확정 연속'; COMMENT ON COLUMN "user_weeks"."finalized_at" IS '월 12:00 크론'`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_weeks" ADD CONSTRAINT "fk_user_weeks_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_weeks" ADD CONSTRAINT "fk_user_weeks_timetable_id" FOREIGN KEY ("timetable_id") REFERENCES "timetables"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "user_weeks" DROP CONSTRAINT "fk_user_weeks_timetable_id"`);
    await queryRunner.query(`ALTER TABLE "user_weeks" DROP CONSTRAINT "fk_user_weeks_user_id"`);
    await queryRunner.query(`DROP TABLE "user_weeks"`);
  }
}
