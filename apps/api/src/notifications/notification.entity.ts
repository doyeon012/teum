import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Record } from '../records/record.entity.js';
import { User } from '../users/user.entity.js';

// docs/ERD.md notifications(#29) — 보낼 알림 큐. 발송 크론(API 3-4)이 채우고·집고(SKIP LOCKED)·보내고·만료시킨다.
// 같은 사람·종류·시각은 한 줄(크론이 겹쳐 채워도 두 번 안 감). 보낸 것·취소·실패는 30일 뒤 정리 크론이 지움.
@Entity('notifications')
@Unique('uq_notifications_user_kind_send_at', ['userId', 'kind', 'sendAt'])
@Index('idx_notifications_status_send_at', ['status', 'sendAt'])
@Index('idx_notifications_record_id', ['recordId'])
@Check(
  'ck_notifications_kind',
  `"kind" IN ('sunday_review', 'monday_gap', 'timer_nag', 'sunday_group', 'midweek_nudge')`,
)
@Check('ck_notifications_status', `"status" IN ('pending', 'sending', 'sent', 'canceled', 'failed')`)
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ type: 'text' })
  kind: string;

  @Column({ type: 'timestamptz' })
  sendAt: Date;

  @Column({ type: 'timestamptz', nullable: true, comment: '월요일 알림이 화요일에 가지 않게' })
  expiresAt: Date | null;

  @Column({ type: 'text', default: 'pending', comment: 'pending · sending · sent · canceled · failed' })
  status: 'pending' | 'sending' | 'sent' | 'canceled' | 'failed';

  @Column({ type: 'smallint', default: 0 })
  attempts: number;

  @Column({ type: 'uuid', nullable: true, comment: '타이머 알림만' })
  recordId: string | null;

  @ManyToOne(() => Record, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'record_id' })
  record?: Record;

  @Column({ type: 'timestamptz', nullable: true })
  sentAt: Date | null;

  @Column({ type: 'text', nullable: true, comment: '마지막 실패 이유: DeviceNotRegistered, 타임아웃…' })
  lastError: string | null;

  @Column({
    type: 'timestamptz',
    nullable: true,
    comment: "'sending' 으로 집은 시각 — 15분 넘게 그대로면 서버가 죽은 것",
  })
  claimedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
