import { MigrationInterface, QueryRunner } from 'typeorm';

// 그룹 만들기·초대·참여(#38, 11-02). 주인 FK 는 NO ACTION — 주인이 탈퇴해도 그룹이 통째로 사라지지 않게(넘기기는 #41 나가기에서).
// challenges.group_id 의 FK 를 여기서 붙인다(칼럼·CHECK 는 CreateChallenges 때부터 있었음).
export class CreateGroups1793800000000 implements MigrationInterface {
  name = 'CreateGroups1793800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "groups" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "owner_id" uuid NOT NULL, "name" text NOT NULL, "invite_code" text NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "closed_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "uq_groups_invite_code" UNIQUE ("invite_code"), CONSTRAINT "ck_groups_name" CHECK (char_length("name") BETWEEN 1 AND 20), CONSTRAINT "pk_groups" PRIMARY KEY ("id")); COMMENT ON COLUMN "groups"."invite_code" IS '난수 base32 10자 — 다시 만들면 옛 링크는 바로 막힘'`,
    );
    await queryRunner.query(
      `CREATE TABLE "group_members" ("group_id" uuid NOT NULL, "user_id" uuid NOT NULL, "joined_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "left_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "pk_group_members" PRIMARY KEY ("group_id", "user_id")); COMMENT ON COLUMN "group_members"."left_at" IS '나가면 지우지 않고 채움(#41)'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_group_members_user_id" ON "group_members" ("user_id")`);
    await queryRunner.query(
      `ALTER TABLE "groups" ADD CONSTRAINT "fk_groups_owner_id" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "group_members" ADD CONSTRAINT "fk_group_members_group_id" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "group_members" ADD CONSTRAINT "fk_group_members_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "challenges" ADD CONSTRAINT "fk_challenges_group_id" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "challenges" DROP CONSTRAINT "fk_challenges_group_id"`);
    await queryRunner.query(`ALTER TABLE "group_members" DROP CONSTRAINT "fk_group_members_user_id"`);
    await queryRunner.query(`ALTER TABLE "group_members" DROP CONSTRAINT "fk_group_members_group_id"`);
    await queryRunner.query(`ALTER TABLE "groups" DROP CONSTRAINT "fk_groups_owner_id"`);
    await queryRunner.query(`DROP INDEX "idx_group_members_user_id"`);
    await queryRunner.query(`DROP TABLE "group_members"`);
    await queryRunner.query(`DROP TABLE "groups"`);
  }
}
