import { MigrationInterface, QueryRunner } from 'typeorm';

// 문의(#51). app_version 대신 client(X-Client) — 로그인 기록과 같은 값(10-26).
export class CreateInquiries1793600000000 implements MigrationInterface {
  name = 'CreateInquiries1793600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "inquiries" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "kind" text NOT NULL, "body" text NOT NULL, "client" text, "user_agent" text, "status" text NOT NULL DEFAULT 'open', "answer" text, "answered_by" uuid, "answered_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "ck_inquiries_kind" CHECK ("kind" IN ('bug', 'idea', 'other')), CONSTRAINT "ck_inquiries_status" CHECK ("status" IN ('open', 'answered', 'closed')), CONSTRAINT "pk_inquiries" PRIMARY KEY ("id")); COMMENT ON COLUMN "inquiries"."kind" IS 'bug · idea · other'; COMMENT ON COLUMN "inquiries"."client" IS 'X-Client: ios|android|web/<버전>'; COMMENT ON COLUMN "inquiries"."user_agent" IS 'User-Agent 헤더(서버가 채움, 300자까지)'; COMMENT ON COLUMN "inquiries"."status" IS 'open · answered · closed'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_inquiries_user_id_created_at_id" ON "inquiries" ("user_id", "created_at", "id")`);
    await queryRunner.query(`CREATE INDEX "idx_inquiries_status_created_at_id" ON "inquiries" ("status", "created_at", "id")`);
    await queryRunner.query(
      `ALTER TABLE "inquiries" ADD CONSTRAINT "fk_inquiries_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "inquiries" ADD CONSTRAINT "fk_inquiries_answered_by" FOREIGN KEY ("answered_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "inquiries" DROP CONSTRAINT "fk_inquiries_answered_by"`);
    await queryRunner.query(`ALTER TABLE "inquiries" DROP CONSTRAINT "fk_inquiries_user_id"`);
    await queryRunner.query(`DROP INDEX "idx_inquiries_status_created_at_id"`);
    await queryRunner.query(`DROP INDEX "idx_inquiries_user_id_created_at_id"`);
    await queryRunner.query(`DROP TABLE "inquiries"`);
  }
}
