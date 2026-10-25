import { MigrationInterface, QueryRunner } from 'typeorm';
import { DEFAULT_CATEGORIES } from '../categories/defaults.js';

// 카테고리 대·소분류(#17). 복합 FK·부분 유니크는 generate 가 못 잡아서 손으로. 끝에 기존 가입자에게 기본 11개를 채운다.
export class CreateCategories1793200000000 implements MigrationInterface {
  name = 'CreateCategories1793200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "categories" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "parent_id" uuid, "name" text NOT NULL, "hidden" boolean NOT NULL DEFAULT false, "sort" smallint NOT NULL DEFAULT 0, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "uq_categories_user_id_id" UNIQUE ("user_id", "id"), CONSTRAINT "pk_categories" PRIMARY KEY ("id")); COMMENT ON COLUMN "categories"."parent_id" IS 'null = 대분류. 같은 사람 것만'; COMMENT ON COLUMN "categories"."hidden" IS '지우지 않고 숨김'; COMMENT ON COLUMN "categories"."sort" IS '기본 11개의 순서. 소분류는 만든 순서(created_at)'`,
    );
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_categories_top_name" ON "categories" ("user_id", "name") WHERE "parent_id" IS NULL`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_categories_sub_name" ON "categories" ("user_id", "parent_id", "name") WHERE "parent_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "categories" ADD CONSTRAINT "fk_categories_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    // 남의 대분류 밑에 못 붙임: (user_id, parent_id) 가 같은 사람의 (user_id, id) 여야 한다
    await queryRunner.query(
      `ALTER TABLE "categories" ADD CONSTRAINT "fk_categories_user_id_parent_id" FOREIGN KEY ("user_id", "parent_id") REFERENCES "categories"("user_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    // 기존 가입자(탈퇴 제외)에게 기본 대분류 11개
    for (const [i, name] of DEFAULT_CATEGORIES.entries()) {
      await queryRunner.query(
        `INSERT INTO "categories" ("user_id", "name", "sort") SELECT "id", $1, $2 FROM "users" WHERE "deleted_at" IS NULL ON CONFLICT DO NOTHING`,
        [name, i],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "categories" DROP CONSTRAINT "fk_categories_user_id_parent_id"`);
    await queryRunner.query(`ALTER TABLE "categories" DROP CONSTRAINT "fk_categories_user_id"`);
    await queryRunner.query(`DROP INDEX "uq_categories_sub_name"`);
    await queryRunner.query(`DROP INDEX "uq_categories_top_name"`);
    await queryRunner.query(`DROP TABLE "categories"`);
  }
}
