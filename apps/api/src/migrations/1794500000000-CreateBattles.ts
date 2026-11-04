import { MigrationInterface, QueryRunner } from 'typeorm';

// 팀 대결 초대·수락(#42, 11-04) — battles. generate 결과에서 이 표 줄만 남김(다른 표 FK·CHECK DROP·COMMENT 줄은 버림, 코드설계 2-6).
export class CreateBattles1794500000000 implements MigrationInterface {
  name = 'CreateBattles1794500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "battles" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "group_a" uuid NOT NULL, "group_b" uuid, "week_start" date, "mode" text NOT NULL, "challenge_a" uuid, "challenge_b" uuid, "invite_code" text, "status" text NOT NULL DEFAULT 'invited', "score_a" numeric(5,4), "score_b" numeric(5,4), "finalized_at" TIMESTAMP WITH TIME ZONE, "stopped_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "uq_battles_invite_code" UNIQUE ("invite_code"), CONSTRAINT "ck_battles_challenge" CHECK ("mode" = 'avg' OR "challenge_a" IS NOT NULL), CONSTRAINT "ck_battles_accepted" CHECK ("status" = 'invited' OR ("group_b" IS NOT NULL AND "week_start" IS NOT NULL AND "group_b" <> "group_a")), CONSTRAINT "ck_battles_invited" CHECK ("status" <> 'invited' OR ("group_b" IS NULL AND "week_start" IS NULL)), CONSTRAINT "ck_battles_status" CHECK ("status" IN ('invited', 'accepted', 'done')), CONSTRAINT "ck_battles_mode" CHECK ("mode" IN ('avg', 'challenge')), CONSTRAINT "pk_battles" PRIMARY KEY ("id")); COMMENT ON COLUMN "battles"."group_b" IS '초대 중엔 null'; COMMENT ON COLUMN "battles"."week_start" IS '대결하는 주(KST 월요일). 초대 중엔 null'; COMMENT ON COLUMN "battles"."mode" IS 'avg = 그룹 챌린지 전부 평균 · challenge = 팀마다 챌린지 하나'; COMMENT ON COLUMN "battles"."invite_code" IS '대결 초대 링크 코드(12자). 수락하면 null'; COMMENT ON COLUMN "battles"."status" IS 'invited · accepted · done'; COMMENT ON COLUMN "battles"."score_a" IS '확정 팀 점수(#43)'; COMMENT ON COLUMN "battles"."stopped_at" IS '그만두기 — 이번 주까지, 다음 주 줄 안 만듦'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_battles_group_b" ON "battles"  ("group_b") `);
    await queryRunner.query(`CREATE INDEX "idx_battles_group_a" ON "battles"  ("group_a") `);
    await queryRunner.query(
      `ALTER TABLE "battles" ADD CONSTRAINT "fk_battles_group_a" FOREIGN KEY ("group_a") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "battles" ADD CONSTRAINT "fk_battles_group_b" FOREIGN KEY ("group_b") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "battles" ADD CONSTRAINT "fk_battles_challenge_a" FOREIGN KEY ("challenge_a") REFERENCES "challenges"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "battles" ADD CONSTRAINT "fk_battles_challenge_b" FOREIGN KEY ("challenge_b") REFERENCES "challenges"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "battles"`);
  }
}
