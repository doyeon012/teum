import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../users/user.entity.js';

// docs/ERD.md week_exceptions — 이번 주만 다른 일정(#30, 11-02). 그 날짜 하루 안(0 ≤ start < end ≤ 1440).
// removes=false 바빠요(야근·여행 — 틈 줄어듦), true 비어요(휴가로 근무 빠짐 — 틈 늘어남, 잠은 안 뺌). 틈 계산은 weeks/gap.ts 하나.
@Entity('week_exceptions')
@Check('ck_week_exceptions_range', '"start_min" >= 0 AND "start_min" < "end_min" AND "end_min" <= 1440') // 마이그레이션에만 있던 것 — 다음 generate 가 지우지 않게(#124)
@Check('ck_week_exceptions_label', 'char_length("label") BETWEEN 1 AND 20')
@Index('idx_week_exceptions_user_id_on_date', ['userId', 'onDate'])
export class WeekException {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'fk_week_exceptions_user_id' })
  user?: User;

  @Column({ type: 'date' })
  onDate: string;

  @Column({ type: 'smallint' })
  startMin: number;

  @Column({ type: 'smallint' })
  endMin: number;

  @Column({ type: 'text' })
  label: string;

  @Column({ type: 'boolean', comment: 'false 바빠요(틈 줄어듦) · true 비어요(틈 늘어남, 잠은 안 뺌)' })
  removes: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
