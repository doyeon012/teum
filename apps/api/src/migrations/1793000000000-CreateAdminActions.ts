import { MigrationInterface, QueryRunner } from 'typeorm';

// 관리자 역할 + 가드(#49). admin_actions 만 — users.role·disabled_at·last_seen_at 은 CreateUsers 에 이미 있다.
export class CreateAdminActions1793000000000 implements MigrationInterface {
  name = 'CreateAdminActions1793000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "admin_actions" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "admin_id" uuid NOT NULL, "action" text NOT NULL, "target_type" text NOT NULL, "target_id" uuid NOT NULL, "detail" jsonb NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "pk_admin_actions" PRIMARY KEY ("id")); COMMENT ON COLUMN "admin_actions"."admin_id" IS '바꾼 관리자(users.id)'; COMMENT ON COLUMN "admin_actions"."action" IS 'disable_user · enable_user · change_role · answer_inquiry · resend_notification …'; COMMENT ON COLUMN "admin_actions"."target_type" IS 'user · inquiry · notification'; COMMENT ON COLUMN "admin_actions"."detail" IS '바꾸기 전·후 + 이유'; COMMENT ON COLUMN "admin_actions"."created_at" IS '지우지 않음'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_admin_actions_target_type_target_id" ON "admin_actions" ("target_type", "target_id")`);
    await queryRunner.query(
      `ALTER TABLE "admin_actions" ADD CONSTRAINT "fk_admin_actions_admin_id" FOREIGN KEY ("admin_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "admin_actions" DROP CONSTRAINT "fk_admin_actions_admin_id"`);
    await queryRunner.query(`DROP INDEX "idx_admin_actions_target_type_target_id"`);
    await queryRunner.query(`DROP TABLE "admin_actions"`);
  }
}
