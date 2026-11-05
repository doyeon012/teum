import type { MigrationInterface, QueryRunner } from 'typeorm';

// records.changed_at(#124) — 타이머 끄기·고치기 시각. 확정은 coalesce(changed_at, created_at) <= 마감 만 센다(크론 시점과 무관하게).
// generate 결과에서 이 칼럼 줄만 남김 — 손 복합 FK DROP·다른 칼럼 comment 줄은 버림(코드설계 2-6).
export class AddRecordChangedAt1794800000000 implements MigrationInterface {
  name = 'AddRecordChangedAt1794800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "records" ADD "changed_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(
      `COMMENT ON COLUMN "records"."changed_at" IS '마지막으로 끝 시각·길이를 바꾼 서버 시각(타이머 끄기·고치기). 확정은 coalesce(changed_at, created_at) <= 마감 만 셈(#124)'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "records" DROP COLUMN "changed_at"`);
  }
}
