import { MigrationInterface, QueryRunner } from 'typeorm';

// 목표 조정(#33, 11-03) — member_periods 에 조정 칸 셋. generate 결과에서 이 셋만 남김:
// 손으로 쓴 복합 FK·CHECK 를 DROP 하자는 줄과 다른 표 COMMENT 줄은 버림(코드설계 2-6).
export class AddPeriodAdjustment1794000000000 implements MigrationInterface {
  name = 'AddPeriodAdjustment1794000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "member_periods" ADD "original_target" integer`);
    await queryRunner.query(`COMMENT ON COLUMN "member_periods"."original_target" IS '조정 전 목표 — 처음 조정 때만 채움(#33)'`);
    await queryRunner.query(`ALTER TABLE "member_periods" ADD "adjusted_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`COMMENT ON COLUMN "member_periods"."adjusted_at" IS '마지막 조정 시각'`);
    await queryRunner.query(`ALTER TABLE "member_periods" ADD "gap_at_adjust" integer`);
    await queryRunner.query(`COMMENT ON COLUMN "member_periods"."gap_at_adjust" IS '조정할 때 그 주 틈(분) — 틈이 더 줄어야 다시 묻는다'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "member_periods" DROP COLUMN "gap_at_adjust"`);
    await queryRunner.query(`ALTER TABLE "member_periods" DROP COLUMN "adjusted_at"`);
    await queryRunner.query(`ALTER TABLE "member_periods" DROP COLUMN "original_target"`);
  }
}
