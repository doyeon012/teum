import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { ChallengeMember } from './challenge-member.entity.js';
import { MonthlyGoal } from '../monthly-goals/monthly-goal.entity.js';

// docs/ERD.md member_periods — 참여자 한 명의 한 기간(주·달) 목표. 만들 때·기록 때 get-or-create.
// 조정 칸(original_target·adjusted_at·gap_at_adjust)은 목표 조정(#33). 월 목표 연결(monthly_goal_id)은 #37 — 지우면 null. 확정 칸(outcome·achieved_rate·finalized_at)은 회고·확정 이슈가 채운다.
@Entity('member_periods')
@Unique('uq_member_periods_member_id_period_start', ['memberId', 'periodStart'])
@Check('ck_member_periods_target', `"target" >= 0`)
@Check('ck_member_periods_min_session', `"min_session_minutes" IS NULL OR "min_session_minutes" BETWEEN 1 AND 1440`)
@Check('ck_member_periods_outcome', `"outcome" IS NULL OR "outcome" IN ('carry', 'stop')`)
export class MemberPeriod {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  memberId: string;

  @ManyToOne(() => ChallengeMember, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'member_id' })
  member?: ChallengeMember;

  @Column({ type: 'date', comment: '주 = KST 월요일, 달 = 1일' })
  periodStart: string;

  @Column({ type: 'date', comment: '주 = 일요일, 달 = 말일' })
  periodEnd: string;

  @Column({ type: 'int', comment: '분(time) 또는 회(count·count_min)' })
  target: number;

  @Column({ type: 'smallint', nullable: true, comment: 'count_min 일 때 1회 최소 분 — 그 기간 스냅샷' })
  minSessionMinutes: number | null;

  @Column({ type: 'int', nullable: true, comment: '조정 전 목표 — 처음 조정 때만 채움(#33)' })
  originalTarget: number | null;

  @Column({ type: 'timestamptz', nullable: true, comment: '마지막 조정 시각' })
  adjustedAt: Date | null;

  @Column({ type: 'int', nullable: true, comment: '조정할 때 그 주 틈(분) — 틈이 더 줄어야 다시 묻는다' })
  gapAtAdjust: number | null;

  @Column({ type: 'uuid', nullable: true, comment: '월 목표 연결(개인, #37) — 그 기간이 속한 달의 내 목표' })
  monthlyGoalId: string | null;

  @ManyToOne(() => MonthlyGoal, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'monthly_goal_id' })
  monthlyGoal?: MonthlyGoal;

  @Column({ type: 'text', nullable: true, comment: '회고 결과 carry · stop' })
  outcome: 'carry' | 'stop' | null;

  @Column({ type: 'numeric', precision: 5, scale: 4, nullable: true, comment: '확정 달성률 0~1' })
  achievedRate: string | null;

  @Column({ type: 'timestamptz', nullable: true, comment: '기간 확정 크론' })
  finalizedAt: Date | null;
}
