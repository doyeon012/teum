import { MigrationInterface, QueryRunner } from 'typeorm';

// 교대 근무 코드 + 근무표(#31, 11-04) — shift_codes · week_shifts. generate 결과에서 이 두 표 줄만 남김:
// 손으로 쓴 복합 FK·CHECK 를 DROP 하자는 줄과 다른 표 COMMENT 줄은 버림(코드설계 2-6).
export class CreateShifts1794300000000 implements MigrationInterface {
  name = 'CreateShifts1794300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "shift_codes" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "code" text NOT NULL, "work_start_min" smallint, "work_end_min" smallint, "work_ends_next_day" boolean NOT NULL DEFAULT false, "sleep_start_min" smallint, "sleep_end_min" smallint, "sleep_day_offset" smallint NOT NULL DEFAULT '0', "sort" smallint NOT NULL DEFAULT '0', "archived_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "ck_shift_codes_offset" CHECK ("sleep_day_offset" BETWEEN 0 AND 1), CONSTRAINT "ck_shift_codes_sleep" CHECK (("sleep_start_min" IS NULL AND "sleep_end_min" IS NULL) OR ("sleep_start_min" BETWEEN 0 AND 1439 AND "sleep_end_min" BETWEEN 1 AND 1440 AND "sleep_start_min" < "sleep_end_min")), CONSTRAINT "ck_shift_codes_work" CHECK (("work_start_min" IS NULL AND "work_end_min" IS NULL) OR ("work_start_min" BETWEEN 0 AND 1439 AND "work_end_min" BETWEEN 0 AND 1440 AND "work_start_min" <> "work_end_min")), CONSTRAINT "ck_shift_codes_code" CHECK (char_length("code") BETWEEN 1 AND 4), CONSTRAINT "pk_shift_codes" PRIMARY KEY ("id")); COMMENT ON COLUMN "shift_codes"."code" IS 'D · E · N · OFF · 직접(1~4자)'; COMMENT ON COLUMN "shift_codes"."work_start_min" IS '근무 시작(분). 근무 없는 코드면 null'; COMMENT ON COLUMN "shift_codes"."work_end_min" IS '근무 끝(분). 시작보다 작거나 같으면 다음 날'; COMMENT ON COLUMN "shift_codes"."work_ends_next_day" IS '근무가 다음 날 끝남(서버가 채움)'; COMMENT ON COLUMN "shift_codes"."sleep_start_min" IS '근무 뒤 잠 시작(분, 그날 하루 안)'; COMMENT ON COLUMN "shift_codes"."sleep_day_offset" IS 'N 근무 → 다음 날 수면 = 1'; COMMENT ON COLUMN "shift_codes"."sort" IS '보여 줄 순서'; COMMENT ON COLUMN "shift_codes"."archived_at" IS '근무표가 가리켜 못 지운 코드'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_shift_codes_user_id" ON "shift_codes"  ("user_id") `);
    await queryRunner.query(
      `CREATE TABLE "week_shifts" ("user_id" uuid NOT NULL, "on_date" date NOT NULL, "shift_code_id" uuid NOT NULL, CONSTRAINT "pk_week_shifts" PRIMARY KEY ("user_id", "on_date")); COMMENT ON COLUMN "week_shifts"."on_date" IS 'KST 날짜'`,
    );
    await queryRunner.query(
      `ALTER TABLE "shift_codes" ADD CONSTRAINT "fk_shift_codes_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "week_shifts" ADD CONSTRAINT "fk_week_shifts_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "week_shifts" ADD CONSTRAINT "fk_week_shifts_shift_code_id" FOREIGN KEY ("shift_code_id") REFERENCES "shift_codes"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "week_shifts"`);
    await queryRunner.query(`DROP TABLE "shift_codes"`);
  }
}
