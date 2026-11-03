import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Category } from '../categories/category.entity.js';
import { User } from '../users/user.entity.js';

// docs/ERD.md monthly_goals(#37). 한 달 방향을 추상적으로 — 문장만 써도 되고 숫자는 선택(시간 또는 횟수, '곳' 같은 단위 글자는 문장에).
// 주 챌린지의 기간 목표(member_periods.monthly_goal_id)가 여기에 연결되면 그 기록이 월 회고에서 이 목표 아래 쌓인다.
@Entity('monthly_goals')
@Index('idx_monthly_goals_user_id_month', ['userId', 'month'])
@Check('ck_monthly_goals_sentence', `char_length("sentence") BETWEEN 1 AND 60`)
@Check('ck_monthly_goals_unit', `"unit" IS NULL OR "unit" IN ('minutes', 'count')`)
@Check('ck_monthly_goals_target', `("target" IS NULL AND "unit" IS NULL) OR ("target" > 0 AND "unit" IS NOT NULL)`)
@Check('ck_monthly_goals_month', `EXTRACT(DAY FROM "month") = 1`)
export class MonthlyGoal {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ type: 'date', comment: '그 달 1일' })
  month: string;

  @Column({ type: 'text' })
  sentence: string;

  @Column({ type: 'int', nullable: true, comment: '선택 — 분(minutes) 또는 회(count)' })
  target: number | null;

  @Column({ type: 'text', nullable: true, comment: 'minutes · count · null(숫자 없음)' })
  unit: 'minutes' | 'count' | null;

  @Column({ type: 'uuid', nullable: true })
  categoryId: string | null;

  @ManyToOne(() => Category, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'category_id' })
  category?: Category;

  @Column({ type: 'timestamptz', nullable: true, comment: "사용자가 '끝냈어요' 누른 시각" })
  doneAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
