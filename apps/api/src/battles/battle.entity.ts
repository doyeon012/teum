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
import { Challenge } from '../challenges/challenge.entity.js';
import { Group } from '../groups/group.entity.js';

// docs/ERD.md battles(#42). 팀 대결 한 주 한 줄 — 초대 중엔 group_b·week_start·challenge_b 가 null.
// 수락하면 다음 주 월요일부터(status accepted). 점수·주 결과·다음 주 줄 만들기는 #43(확정 크론). 그만두기 = stopped_at(이번 주까지).
// 한 그룹은 살아 있는 대결(초대 중·수락, 그만두지 않음) 하나만 — 서비스가 두 그룹 행을 잠그고 확인.
@Entity('battles')
@Unique('uq_battles_invite_code', ['inviteCode'])
@Index('idx_battles_group_a', ['groupA'])
@Index('idx_battles_group_b', ['groupB'])
@Index('uq_battles_group_a_week', ['groupA', 'weekStart'], {
  unique: true,
  where: '"week_start" IS NOT NULL AND "stopped_at" IS NULL',
}) // 확정 크론이 다음 주 줄을 두 번 만들지 않게(#43). 그만둔 줄은 빼서 같은 주에 새 대결을 받을 수 있게
@Check('ck_battles_mode', `"mode" IN ('avg', 'challenge')`)
@Check('ck_battles_status', `"status" IN ('invited', 'accepted', 'done')`)
@Check('ck_battles_invited', `"status" <> 'invited' OR ("group_b" IS NULL AND "week_start" IS NULL)`)
@Check(
  'ck_battles_accepted',
  `"status" = 'invited' OR ("group_b" IS NOT NULL AND "week_start" IS NOT NULL AND "group_b" <> "group_a")`,
)
@Check('ck_battles_challenge', `"mode" = 'avg' OR "challenge_a" IS NOT NULL`)
export class Battle {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  groupA: string;

  @ManyToOne(() => Group, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_a' })
  a?: Group;

  @Column({ type: 'uuid', nullable: true, comment: '초대 중엔 null' })
  groupB: string | null;

  @ManyToOne(() => Group, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_b' })
  b?: Group;

  @Column({ type: 'date', nullable: true, comment: '대결하는 주(KST 월요일). 초대 중엔 null' })
  weekStart: string | null;

  @Column({ type: 'text', comment: 'avg = 그룹 챌린지 전부 평균 · challenge = 팀마다 챌린지 하나' })
  mode: 'avg' | 'challenge';

  @Column({ type: 'uuid', nullable: true })
  challengeA: string | null;

  @ManyToOne(() => Challenge, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'challenge_a' })
  chA?: Challenge;

  @Column({ type: 'uuid', nullable: true })
  challengeB: string | null;

  @ManyToOne(() => Challenge, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'challenge_b' })
  chB?: Challenge;

  @Column({ type: 'text', nullable: true, comment: '대결 초대 링크 코드(12자). 수락하면 null' })
  inviteCode: string | null;

  @Column({ type: 'text', default: 'invited', comment: 'invited · accepted · done' })
  status: 'invited' | 'accepted' | 'done';

  @Column({ type: 'numeric', precision: 5, scale: 4, nullable: true, comment: '확정 팀 점수(#43)' })
  scoreA: string | null;

  @Column({ type: 'numeric', precision: 5, scale: 4, nullable: true })
  scoreB: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  finalizedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true, comment: '그만두기 — 이번 주까지, 다음 주 줄 안 만듦' })
  stoppedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
