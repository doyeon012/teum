import { MigrationInterface, QueryRunner } from 'typeorm';

// 로그인 기록(#50). user_id 는 FK 없이 둔다 — 탈퇴해도 users 행은 남고(soft), 기록은 90일 뒤 사라지므로 묶을 이유가 없다.
export class CreateLoginEvents1793100000000 implements MigrationInterface {
  name = 'CreateLoginEvents1793100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "login_events" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid, "result" text NOT NULL, "reason" text, "client" text, "ip" inet, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "pk_login_events" PRIMARY KEY ("id")); COMMENT ON COLUMN "login_events"."user_id" IS '누군지 모르는 실패(구글 토큰 불량)면 null. 막힘·탈퇴는 아는 사람이라 넣음'; COMMENT ON COLUMN "login_events"."reason" IS '실패 이유 google_token · disabled · deleted, 성공이면 null'; COMMENT ON COLUMN "login_events"."client" IS 'X-Client: ios|android|web/<버전>'; COMMENT ON COLUMN "login_events"."created_at" IS '90일 뒤 삭제'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_login_events_created_at_id" ON "login_events" ("created_at", "id")`);
    await queryRunner.query(`CREATE INDEX "idx_login_events_user_id" ON "login_events" ("user_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "idx_login_events_user_id"`);
    await queryRunner.query(`DROP INDEX "idx_login_events_created_at_id"`);
    await queryRunner.query(`DROP TABLE "login_events"`);
  }
}
