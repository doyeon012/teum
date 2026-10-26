import { MigrationInterface, QueryRunner } from 'typeorm';

// 기록(#20). generate 결과에서 categories 손 FK DROP 은 버렸고, member_id 단일 FK 대신 (member_id, user_id) 복합 FK 로 바꿨다(ERD: 기록의 주인 = 참여의 주인).
export class CreateRecords1793400000000 implements MigrationInterface {
  name = 'CreateRecords1793400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "records" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "member_id" uuid NOT NULL, "client_event_id" uuid NOT NULL, "started_at" TIMESTAMP WITH TIME ZONE NOT NULL, "ended_at" TIMESTAMP WITH TIME ZONE, "qty" smallint NOT NULL DEFAULT '1', "source" text NOT NULL, "rev" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "uq_records_user_id_client_event_id" UNIQUE ("user_id", "client_event_id"), CONSTRAINT "ck_records_source" CHECK ("source" IN ('tap', 'plus', 'timer', 'edit')), CONSTRAINT "ck_records_qty" CHECK ("qty" >= 1), CONSTRAINT "ck_records_range" CHECK ("ended_at" IS NULL OR ("ended_at" >= "started_at" AND "ended_at" - "started_at" <= interval '24 hours')), CONSTRAINT "pk_records" PRIMARY KEY ("id")); COMMENT ON COLUMN "records"."member_id" IS '어느 참여(챌린지)의 기록인지'; COMMENT ON COLUMN "records"."client_event_id" IS '기기가 만듦 — 재전송해도 한 번만'; COMMENT ON COLUMN "records"."ended_at" IS 'null = 켜진 타이머(⑥)'; COMMENT ON COLUMN "records"."qty" IS '횟수 챌린지의 개수(코테 2문제 = 2). 시간 챌린지는 1'; COMMENT ON COLUMN "records"."source" IS 'tap(+N분·+n회·방금 끝) · plus · timer · edit'; COMMENT ON COLUMN "records"."rev" IS '오프라인 수정 충돌: 큰 값이 이김(②)'; COMMENT ON COLUMN "records"."deleted_at" IS '되돌리기·삭제. 30일 뒤 정리'`);
    await queryRunner.query(`CREATE INDEX "idx_records_user_id_ended_at" ON "records" ("user_id", "ended_at") `);
    await queryRunner.query(`CREATE INDEX "idx_records_member_id_started_at" ON "records" ("member_id", "started_at") `);
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_records_running_timer" ON "records" ("user_id") WHERE "ended_at" IS NULL AND "deleted_at" IS NULL`);
    await queryRunner.query(`ALTER TABLE "records" ADD CONSTRAINT "fk_records_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "records" ADD CONSTRAINT "fk_records_member_id_user_id" FOREIGN KEY ("member_id", "user_id") REFERENCES "challenge_members"("id", "user_id") ON DELETE CASCADE ON UPDATE NO ACTION`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "records" DROP CONSTRAINT "fk_records_member_id_user_id"`);
    await queryRunner.query(`ALTER TABLE "records" DROP CONSTRAINT "fk_records_user_id"`);
    await queryRunner.query(`DROP INDEX "uq_records_running_timer"`);
    await queryRunner.query(`DROP INDEX "idx_records_member_id_started_at"`);
    await queryRunner.query(`DROP INDEX "idx_records_user_id_ended_at"`);
    await queryRunner.query(`DROP TABLE "records"`);
  }
}
