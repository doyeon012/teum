import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { User } from '../users/user.entity.js';

// docs/ERD.md notification_prefs(#29·#28) — 사람·종류마다 켜기·요일·정시. 행이 없으면 kinds.ts DEFAULTS.
@Entity('notification_prefs')
@Check(
  'ck_notification_prefs_kind',
  `"kind" IN ('sunday_review', 'monday_gap', 'timer_nag', 'sunday_group', 'midweek_nudge')`,
)
@Check(
  'ck_notification_prefs_time',
  `("weekday" IS NULL OR "weekday" BETWEEN 0 AND 6) AND ("hour" IS NULL OR "hour" BETWEEN 0 AND 23)`,
)
export class NotificationPref {
  @PrimaryColumn({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @PrimaryColumn({ type: 'text' })
  kind: string;

  @Column({ type: 'boolean' })
  enabled: boolean;

  @Column({ type: 'smallint', nullable: true, comment: '0=월 … 6=일(KST). 타이머는 null' })
  weekday: number | null;

  @Column({ type: 'smallint', nullable: true, comment: '정시 0~23(KST). 타이머는 null' })
  hour: number | null;
}
