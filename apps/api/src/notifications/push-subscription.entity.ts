import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { User } from '../users/user.entity.js';

// docs/ERD.md push_subscriptions — 기기마다 Expo 푸시 토큰 하나(웹 푸시는 안 함, 10-19). 등록 API·설정 화면은 #28.
// Expo 가 DeviceNotRegistered 를 돌려주면 발송 크론이 지운다.
@Entity('push_subscriptions')
@Unique('uq_push_subscriptions_token', ['token'])
@Index('idx_push_subscriptions_user_id', ['userId'])
@Check('ck_push_subscriptions_platform', `"platform" IN ('ios', 'android')`)
export class PushSubscription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ type: 'text', comment: 'ExponentPushToken[…]' })
  token: string;

  @Column({ type: 'text' })
  platform: 'ios' | 'android';

  @Column({ type: 'timestamptz', default: () => 'now()' })
  lastSeenAt: Date;
}
