import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type LoginFailReason = 'google_token' | 'link_code' | 'disabled' | 'deleted';

// docs/ERD.md login_events. 로그인 성공·실패 한 줄씩. 90일 뒤 cleanup 이 지운다.
// 쓰기는 auth(로그인한 자리), 읽기는 admin 이 집계 모듈로 (코드설계 2장 예외 1).
@Entity('login_events')
@Index(['createdAt', 'id'])
@Index(['userId'])
export class LoginEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true, comment: '누군지 모르는 실패(구글 토큰 불량)면 null. 막힘·탈퇴는 아는 사람이라 넣음' })
  userId: string | null;

  @Column({ type: 'text' })
  result: 'success' | 'fail';

  @Column({ type: 'text', nullable: true, comment: '실패 이유 google_token · link_code · disabled · deleted, 성공이면 null' })
  reason: LoginFailReason | null;

  @Column({ type: 'text', nullable: true, comment: 'X-Client: ios|android|web/<버전>' })
  client: string | null;

  @Column({ type: 'inet', nullable: true })
  ip: string | null;

  @CreateDateColumn({ type: 'timestamptz', comment: '90일 뒤 삭제' })
  createdAt: Date;
}
