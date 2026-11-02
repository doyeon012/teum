import { MigrationInterface, QueryRunner } from 'typeorm';

// #41 전(#38 배포 뒤)에 탈퇴한 사람의 그룹 정리 — 그 뒤 탈퇴는 AccountService 가 한 트랜잭션에서 한다.
// 탈퇴자의 그룹·그룹 챌린지 참여를 끊고, 주인이 탈퇴한 그룹은 남은 첫 사람에게(없으면 닫기), 탈퇴자가 만든 그룹 챌린지는 그 그룹 주인에게.
// 데이터 정리라 되돌리지 않는다(down 은 아무것도 안 함). 대상이 없으면 아무 행도 안 바뀜.
export class CleanupWithdrawnGroupMembers1793900000000 implements MigrationInterface {
  name = 'CleanupWithdrawnGroupMembers1793900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE challenge_members cm SET left_at = now() FROM challenges c, users u
        WHERE c.id = cm.challenge_id AND c.group_id IS NOT NULL AND u.id = cm.user_id AND u.deleted_at IS NOT NULL AND cm.left_at IS NULL`,
    );
    await queryRunner.query(
      `UPDATE group_members gm SET left_at = now() FROM users u WHERE u.id = gm.user_id AND u.deleted_at IS NOT NULL AND gm.left_at IS NULL`,
    );
    await queryRunner.query(
      `UPDATE groups g SET owner_id = n.user_id
         FROM (SELECT DISTINCT ON (gm.group_id) gm.group_id, gm.user_id FROM group_members gm JOIN users u ON u.id = gm.user_id
                WHERE gm.left_at IS NULL AND u.deleted_at IS NULL ORDER BY gm.group_id, gm.joined_at, gm.user_id) n, users o
        WHERE n.group_id = g.id AND o.id = g.owner_id AND o.deleted_at IS NOT NULL AND g.closed_at IS NULL`,
    );
    await queryRunner.query(
      `UPDATE groups g SET closed_at = now() WHERE g.closed_at IS NULL AND NOT EXISTS
         (SELECT 1 FROM group_members gm JOIN users u ON u.id = gm.user_id WHERE gm.group_id = g.id AND gm.left_at IS NULL AND u.deleted_at IS NULL)`,
    );
    await queryRunner.query(
      `UPDATE challenges c SET owner_id = g.owner_id FROM groups g, users u
        WHERE c.group_id = g.id AND u.id = c.owner_id AND u.deleted_at IS NOT NULL AND g.closed_at IS NULL AND c.owner_id <> g.owner_id`,
    );
  }

  public async down(): Promise<void> {
    // 데이터 정리 — 되돌리지 않음
  }
}
