import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../users/user.entity.js';

// docs/ERD.md admin_actions. 관리자가 무언가를 바꾼 기록 — 지우지 않는다(인프라 7장). 보는 화면은 일부러 없음(DB 직접 조회).
// 쓰는 쪽은 각 관리자 서비스가 같은 트랜잭션에서 직접 INSERT(코드설계 2-4 — 전·후 값을 아는 건 서비스뿐).
@Entity('admin_actions')
@Index(['targetType', 'targetId'])
export class AdminAction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', comment: '바꾼 관리자(users.id)' })
  adminId: string;

  @ManyToOne(() => User, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'admin_id' })
  admin: User;

  @Column({ type: 'text', comment: 'disable_user · enable_user · change_role · answer_inquiry · resend_notification …' })
  action: string;

  @Column({ type: 'text', comment: 'user · inquiry · notification' })
  targetType: string;

  @Column({ type: 'uuid' })
  targetId: string;

  @Column({ type: 'jsonb', comment: '바꾸기 전·후 + 이유' })
  detail: object;

  @CreateDateColumn({ type: 'timestamptz', comment: '지우지 않음' })
  createdAt: Date;
}
