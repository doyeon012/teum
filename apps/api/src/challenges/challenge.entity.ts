import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Category } from '../categories/category.entity.js';
import { Group } from '../groups/group.entity.js';
import { User } from '../users/user.entity.js';

export const MEASURES = ['time', 'count', 'count_min'] as const;
export type Measure = (typeof MEASURES)[number];
export const PERIODS = ['week', 'month'] as const;
export type Period = (typeof PERIODS)[number];
export const SCOPES = ['solo', 'group'] as const;
export type Scope = (typeof SCOPES)[number];
export const WHEN_HINTS = ['commute', 'lunch', 'evening', 'weekend'] as const;
export type WhenHint = (typeof WHEN_HINTS)[number];

// docs/ERD.md challenges. 기간·scope 는 만든 뒤 못 바꾼다(지난 달성률·공개 범위 보호) — 새로 만든다.
// 측정은 아직 안 쓴 혼자 챌린지(기록·확정 기간 없음)만 바꿀 수 있다(#165).
// scope='group' 이면 group_id 필수(CHECK). group_id FK 는 #38(11-02)에서 붙임 — 그룹 챌린지는 만든 사람 말고도 참여 행으로 들어온다.
// 지우지 않고 archived_at 으로 끝낸다(기록·지난 달성률은 남음).
@Entity('challenges')
@Index('idx_challenges_owner_id', ['ownerId'])
@Check('ck_challenges_measure', `"measure" IN ('time', 'count', 'count_min')`)
@Check('ck_challenges_period', `"period" IN ('week', 'month')`)
@Check('ck_challenges_scope', `"scope" IN ('solo', 'group')`)
@Check('ck_challenges_scope_group', `("scope" = 'group') = ("group_id" IS NOT NULL)`)
@Check('ck_challenges_when_hint', `"when_hint" IS NULL OR "when_hint" IN ('commute', 'lunch', 'evening', 'weekend')`)
export class Challenge {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  ownerId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'owner_id' })
  owner?: User;

  @Column({ type: 'text' })
  name: string;

  @Column({ type: 'uuid', nullable: true, comment: '내 카테고리(대·소분류 아무거나). 없어도 됨' })
  categoryId: string | null;

  @ManyToOne(() => Category, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'category_id' })
  category?: Category | null;

  @Column({ type: 'text', comment: 'time(총 시간) · count(횟수) · count_min(횟수+1회 최소). 못 바꿈' })
  measure: Measure;

  @Column({ type: 'text', comment: 'week · month. 못 바꿈' })
  period: Period;

  @Column({ type: 'boolean', default: true, comment: '다음에도 이어하기' })
  repeats: boolean;

  @Column({ type: 'text', default: 'solo', comment: 'solo · group. 못 바꿈' })
  scope: Scope;

  @Column({ type: 'uuid', nullable: true, comment: 'scope=group 일 때만' })
  groupId: string | null;

  @ManyToOne(() => Group, { onDelete: 'NO ACTION', nullable: true })
  @JoinColumn({ name: 'group_id', foreignKeyConstraintName: 'fk_challenges_group_id' })
  group?: Group | null;

  @Column({ type: 'boolean', default: false, comment: '습관 = 틈 0분 (틈 사용량에 안 들어감)' })
  isHabit: boolean;

  @Column({ type: 'text', nullable: true, comment: '언제 — 틈 묶음 코드. ④ 오늘 묶음 매칭용' })
  whenHint: WhenHint | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz', nullable: true, comment: '끝내기 — 지우지 않음' })
  archivedAt: Date | null;
}
