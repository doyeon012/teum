import { MigrationInterface, QueryRunner } from 'typeorm';

// 블록 종류에 commute(출퇴근, 틈으로 셈) · rest(쉬기, 틈에서 뺌) 추가 (10-23). CHECK 식만 바뀐 건 migration:generate 가 못 잡아서 손으로 씀.
export class AddCommuteBlockKind1792742398845 implements MigrationInterface {
  name = 'AddCommuteBlockKind1792742398845';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "timetable_blocks" DROP CONSTRAINT "ck_timetable_blocks_kind"`);
    await queryRunner.query(
      `ALTER TABLE "timetable_blocks" ADD CONSTRAINT "ck_timetable_blocks_kind" CHECK ("kind" IN ('sleep', 'meal', 'fixed', 'commute', 'rest'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "timetable_blocks" DROP CONSTRAINT "ck_timetable_blocks_kind"`);
    await queryRunner.query(
      `ALTER TABLE "timetable_blocks" ADD CONSTRAINT "ck_timetable_blocks_kind" CHECK ("kind" IN ('sleep', 'meal', 'fixed'))`,
    );
  }
}
