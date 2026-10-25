import { MigrationInterface, QueryRunner } from 'typeorm';

// 챌린지 만들기 — 혼자(#18). generate 결과에서 두 줄은 버렸다(코드설계 2-6): categories 손 FK DROP, 로컬 DB 에만 있던 옛 admin_actions 인덱스 이름 바꾸기.
// group_id 의 FK 는 groups 테이블이 생기는 ⑤에서 붙인다.
export class CreateChallenges1793300000000 implements MigrationInterface {
  name = 'CreateChallenges1793300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "challenges" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "owner_id" uuid NOT NULL, "name" text NOT NULL, "category_id" uuid, "measure" text NOT NULL, "period" text NOT NULL, "repeats" boolean NOT NULL DEFAULT true, "scope" text NOT NULL DEFAULT 'solo', "group_id" uuid, "is_habit" boolean NOT NULL DEFAULT false, "when_hint" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "archived_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "ck_challenges_when_hint" CHECK ("when_hint" IS NULL OR "when_hint" IN ('commute', 'lunch', 'evening', 'weekend')), CONSTRAINT "ck_challenges_scope_group" CHECK (("scope" = 'group') = ("group_id" IS NOT NULL)), CONSTRAINT "ck_challenges_scope" CHECK ("scope" IN ('solo', 'group')), CONSTRAINT "ck_challenges_period" CHECK ("period" IN ('week', 'month')), CONSTRAINT "ck_challenges_measure" CHECK ("measure" IN ('time', 'count', 'count_min')), CONSTRAINT "pk_challenges" PRIMARY KEY ("id")); COMMENT ON COLUMN "challenges"."category_id" IS '내 카테고리(대·소분류 아무거나). 없어도 됨'; COMMENT ON COLUMN "challenges"."measure" IS 'time(총 시간) · count(횟수) · count_min(횟수+1회 최소). 못 바꿈'; COMMENT ON COLUMN "challenges"."period" IS 'week · month. 못 바꿈'; COMMENT ON COLUMN "challenges"."repeats" IS '다음에도 이어하기'; COMMENT ON COLUMN "challenges"."scope" IS 'solo · group. 못 바꿈'; COMMENT ON COLUMN "challenges"."group_id" IS 'scope=group 일 때만. FK 는 ⑤에서'; COMMENT ON COLUMN "challenges"."is_habit" IS '습관 = 틈 0분 (틈 사용량에 안 들어감)'; COMMENT ON COLUMN "challenges"."when_hint" IS '언제 — 틈 묶음 코드. ④ 오늘 묶음 매칭용'; COMMENT ON COLUMN "challenges"."archived_at" IS '끝내기 — 지우지 않음'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_challenges_owner_id" ON "challenges" ("owner_id")`);
    await queryRunner.query(
      `CREATE TABLE "challenge_members" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "challenge_id" uuid NOT NULL, "user_id" uuid NOT NULL, "joined_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "left_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "uq_challenge_members_id_user_id" UNIQUE ("id", "user_id"), CONSTRAINT "uq_challenge_members_challenge_id_user_id" UNIQUE ("challenge_id", "user_id"), CONSTRAINT "pk_challenge_members" PRIMARY KEY ("id")); COMMENT ON COLUMN "challenge_members"."left_at" IS '그룹 나가기(⑤). 혼자는 늘 null'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_challenge_members_user_id" ON "challenge_members" ("user_id")`);
    await queryRunner.query(
      `CREATE TABLE "member_periods" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "member_id" uuid NOT NULL, "period_start" date NOT NULL, "period_end" date NOT NULL, "target" integer NOT NULL, "min_session_minutes" smallint, "outcome" text, "achieved_rate" numeric(5,4), "finalized_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "uq_member_periods_member_id_period_start" UNIQUE ("member_id", "period_start"), CONSTRAINT "ck_member_periods_outcome" CHECK ("outcome" IS NULL OR "outcome" IN ('carry', 'stop')), CONSTRAINT "ck_member_periods_min_session" CHECK ("min_session_minutes" IS NULL OR "min_session_minutes" BETWEEN 1 AND 1440), CONSTRAINT "ck_member_periods_target" CHECK ("target" >= 0), CONSTRAINT "pk_member_periods" PRIMARY KEY ("id")); COMMENT ON COLUMN "member_periods"."period_start" IS '주 = KST 월요일, 달 = 1일'; COMMENT ON COLUMN "member_periods"."period_end" IS '주 = 일요일, 달 = 말일'; COMMENT ON COLUMN "member_periods"."target" IS '분(time) 또는 회(count·count_min)'; COMMENT ON COLUMN "member_periods"."min_session_minutes" IS 'count_min 일 때 1회 최소 분 — 그 기간 스냅샷'; COMMENT ON COLUMN "member_periods"."outcome" IS '회고 결과 carry · stop'; COMMENT ON COLUMN "member_periods"."achieved_rate" IS '확정 달성률 0~1'; COMMENT ON COLUMN "member_periods"."finalized_at" IS '기간 확정 크론'`,
    );
    await queryRunner.query(
      `ALTER TABLE "challenges" ADD CONSTRAINT "fk_challenges_owner_id" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "challenges" ADD CONSTRAINT "fk_challenges_category_id" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "challenge_members" ADD CONSTRAINT "fk_challenge_members_challenge_id" FOREIGN KEY ("challenge_id") REFERENCES "challenges"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "challenge_members" ADD CONSTRAINT "fk_challenge_members_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "member_periods" ADD CONSTRAINT "fk_member_periods_member_id" FOREIGN KEY ("member_id") REFERENCES "challenge_members"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "member_periods" DROP CONSTRAINT "fk_member_periods_member_id"`);
    await queryRunner.query(`ALTER TABLE "challenge_members" DROP CONSTRAINT "fk_challenge_members_user_id"`);
    await queryRunner.query(`ALTER TABLE "challenge_members" DROP CONSTRAINT "fk_challenge_members_challenge_id"`);
    await queryRunner.query(`ALTER TABLE "challenges" DROP CONSTRAINT "fk_challenges_category_id"`);
    await queryRunner.query(`ALTER TABLE "challenges" DROP CONSTRAINT "fk_challenges_owner_id"`);
    await queryRunner.query(`DROP TABLE "member_periods"`);
    await queryRunner.query(`DROP INDEX "idx_challenge_members_user_id"`);
    await queryRunner.query(`DROP TABLE "challenge_members"`);
    await queryRunner.query(`DROP INDEX "idx_challenges_owner_id"`);
    await queryRunner.query(`DROP TABLE "challenges"`);
  }
}
