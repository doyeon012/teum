import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Challenge } from '../challenges/challenge.entity.js';
import { User } from '../users/user.entity.js';

// docs/ERD.md plans — 틈에 넣은 계획(#207, 12-04). 그 요일 하루 안(0 ≤ start < end ≤ 1440).
// week_start null = 매주, 날짜 = 그 주(KST 월요일)만. 틈 · 채움 · 확정 숫자에는 안 들어간다 — 보여 주기만.
@Entity('plans')
@Check('ck_plans_range', '"start_min" >= 0 AND "start_min" < "end_min" AND "end_min" <= 1440')
@Check('ck_plans_weekday', '"weekday" BETWEEN 0 AND 6')
@Index('idx_plans_user_id_week_start', ['userId', 'weekStart'])
export class Plan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'fk_plans_user_id' })
  user?: User;

  @Column({ type: 'uuid' })
  challengeId: string;

  @ManyToOne(() => Challenge, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'challenge_id', foreignKeyConstraintName: 'fk_plans_challenge_id' })
  challenge?: Challenge;

  @Column({ type: 'smallint', comment: '0=월 … 6=일' })
  weekday: number;

  @Column({ type: 'smallint' })
  startMin: number;

  @Column({ type: 'smallint' })
  endMin: number;

  @Column({ type: 'date', nullable: true, comment: 'null = 매주 · 날짜 = 그 주(KST 월요일)만' })
  weekStart: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
