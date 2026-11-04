import { MigrationInterface, QueryRunner } from 'typeorm';

// 팀 대결 점수(#43, 11-04) — 확정 크론이 다음 주 대결 줄을 두 번 만들지 않게(group_a, week_start) 부분 유니크. 그만둔 줄은 빼서 같은 주에 새 대결을 받을 수 있게.
// generate 결과에서 이 줄만 남김(다른 표 FK·CHECK DROP·COMMENT 줄은 버림, 코드설계 2-6).
export class BattleWeekUnique1794600000000 implements MigrationInterface {
  name = 'BattleWeekUnique1794600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_battles_group_a_week" ON "battles" ("group_a", "week_start") WHERE "week_start" IS NOT NULL AND "stopped_at" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."uq_battles_group_a_week"`);
  }
}
