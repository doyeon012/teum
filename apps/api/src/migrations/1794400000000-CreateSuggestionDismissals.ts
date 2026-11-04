import { MigrationInterface, QueryRunner } from 'typeorm';

// 앱 제안 '괜찮아요'(#35, 11-04) — suggestion_dismissals. generate 결과에서 이 표 줄만 남김(다른 표 FK·CHECK DROP·COMMENT 줄은 버림, 코드설계 2-6).
export class CreateSuggestionDismissals1794400000000 implements MigrationInterface {
  name = 'CreateSuggestionDismissals1794400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "suggestion_dismissals" ("user_id" uuid NOT NULL, "suggestion_key" text NOT NULL, "week_start" date NOT NULL, CONSTRAINT "ck_suggestion_dismissals_key" CHECK (char_length("suggestion_key") BETWEEN 1 AND 80), CONSTRAINT "pk_suggestion_dismissals" PRIMARY KEY ("user_id", "suggestion_key", "week_start")); COMMENT ON COLUMN "suggestion_dismissals"."week_start" IS 'KST 월요일'`,
    );
    await queryRunner.query(
      `ALTER TABLE "suggestion_dismissals" ADD CONSTRAINT "fk_suggestion_dismissals_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "suggestion_dismissals"`);
  }
}
