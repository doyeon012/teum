import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Timetable } from '../timetables/timetable.entity.js';
import { User } from '../users/user.entity.js';

// docs/ERD.md user_weeks — 사람마다 주마다 1행. GET /weeks/{week} 가 없으면 만들고 그때 틈을 계산해 둔다(순위 분모).
// 확정값(filled_minutes·streak·finalized_at)은 월 12:00 크론(②)이 채운다. 조정·회고 칸은 ④·①.
@Entity('user_weeks')
export class UserWeek {
  @PrimaryColumn({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @PrimaryColumn({ type: 'date', comment: 'KST 월요일' })
  weekStart: string;

  @Column({ type: 'uuid', comment: '그 주에 쓴 시간표 — 시간표를 고쳐도 이번 주는 그대로' })
  timetableId: string;

  @ManyToOne(() => Timetable)
  @JoinColumn({ name: 'timetable_id' })
  timetable?: Timetable;

  @Column({
    type: 'boolean',
    default: false,
    comment: '그 주 틈을 계산할 때 쓴 식사 설정 — 나중에 바꿔도 이번 주 숫자가 안 어긋나게(리뷰 10-23)',
  })
  mealsAsGap: boolean;

  @Column({ type: 'boolean', default: false, comment: '쉬어가기 — 여기 한 곳만' })
  isRest: boolean;

  @Column({ type: 'boolean', default: false, comment: "조정 제안 '그대로'" })
  adjustDismissed: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @Column({ type: 'int', comment: '그 주 틈 — 주 행 만들 때 계산, 확정 전엔 예외 바꿀 때 다시, 월 12:00 확정' })
  gapMinutes: number;

  @Column({ type: 'int', nullable: true, comment: '확정 채운 시간 (틈을 넘으면 틈까지) — 채움률 순위' })
  filledMinutes: number | null;

  @Column({ type: 'int', nullable: true, comment: '확정 연속' })
  streak: number | null;

  @Column({ type: 'timestamptz', nullable: true, comment: '월 12:00 크론' })
  finalizedAt: Date | null;
}
