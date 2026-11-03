import { MigrationInterface, QueryRunner } from 'typeorm';

// 응원 이모지(#40, 11-03) — cheers. 같은 대상·이모지 하루 한 번은 부분 유니크 2개(ERD 제약 표). generate 결과에서 cheers 줄만 남김:
// 손으로 쓴 복합 FK·CHECK 를 DROP 하자는 줄과 다른 표 COMMENT 줄은 버림(코드설계 2-6).
export class CreateCheers1794200000000 implements MigrationInterface {
  name = 'CreateCheers1794200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "cheers" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "from_user" uuid NOT NULL, "to_user" uuid NOT NULL, "to_member" uuid, "emoji" text NOT NULL, "on_date" date NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "ck_cheers_not_self" CHECK ("from_user" <> "to_user"), CONSTRAINT "ck_cheers_emoji" CHECK ("emoji" IN ('👏', '🔥', '💪', '❤️')), CONSTRAINT "pk_cheers" PRIMARY KEY ("id")); COMMENT ON COLUMN "cheers"."to_member" IS '그룹 카드에서 보내면 그 참여, 순위에서 보내면 null'; COMMENT ON COLUMN "cheers"."on_date" IS 'KST 날짜 — 하루 한 번'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_cheers_to_user_on_date" ON "cheers"  ("to_user", "on_date") `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_cheers_person_daily" ON "cheers"  ("from_user", "to_user", "emoji", "on_date") WHERE "to_member" IS NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_cheers_member_daily" ON "cheers"  ("from_user", "to_member", "emoji", "on_date") WHERE "to_member" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "cheers" ADD CONSTRAINT "fk_cheers_from_user" FOREIGN KEY ("from_user") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "cheers" ADD CONSTRAINT "fk_cheers_to_user" FOREIGN KEY ("to_user") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "cheers" ADD CONSTRAINT "fk_cheers_to_member" FOREIGN KEY ("to_member") REFERENCES "challenge_members"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "cheers"`);
  }
}
