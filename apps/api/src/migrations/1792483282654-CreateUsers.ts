import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateUsers1792483282654 implements MigrationInterface {
    name = 'CreateUsers1792483282654'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "google_sub" text NOT NULL, "email" text, "name" text, "nickname" text NOT NULL, "token_version" integer NOT NULL DEFAULT '0', "hide_from_ranking" boolean NOT NULL DEFAULT false, "types" text array, "custom_type" text, "meals_as_gap" boolean NOT NULL DEFAULT false, "role" text NOT NULL DEFAULT 'user', "best_streak" integer NOT NULL DEFAULT '0', "last_seen_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "disabled_at" TIMESTAMP WITH TIME ZONE, "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "uq_users_google_sub" UNIQUE ("google_sub"), CONSTRAINT "uq_users_nickname" UNIQUE ("nickname"), CONSTRAINT "ck_users_role" CHECK ("role" IN ('user', 'admin')), CONSTRAINT "pk_users" PRIMARY KEY ("id")); COMMENT ON COLUMN "users"."email" IS '탈퇴 시 삭제'; COMMENT ON COLUMN "users"."name" IS '탈퇴 시 삭제'; COMMENT ON COLUMN "users"."nickname" IS '순위에 보이는 이름. 가입 때 ''틈러1234'''; COMMENT ON COLUMN "users"."token_version" IS '모든 기기 로그아웃 때 +1, JWT 와 비교'; COMMENT ON COLUMN "users"."types" IS 'null = 아직 안 고름(온보딩 2번)'; COMMENT ON COLUMN "users"."last_seen_at" IS '하루 1번만 갱신(KST)'; COMMENT ON COLUMN "users"."disabled_at" IS '관리자가 로그인 막음'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "users"`);
    }

}
