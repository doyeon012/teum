import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../users/user.entity.js';

// docs/ERD.md shift_codes(#31) — 교대 근무 코드 D/E/N/OFF(이름은 1~4자 직접). 근무 시각 + 근무 뒤 잠(N → 다음 날 08–15 같은).
// 근무 없는 코드(OFF)는 근무 칸이 null. 끝 ≤ 시작이면 다음 날에 끝(work_ends_next_day, 서버가 채움).
// 근무표(week_shifts)가 가리키는 코드는 지우지 않고 archived_at(지난 주 틈이 바뀌지 않게) — ERD 에 칸 추가(11-03).
@Entity('shift_codes')
@Index('idx_shift_codes_user_id', ['userId'])
@Check('ck_shift_codes_code', `char_length("code") BETWEEN 1 AND 4`)
@Check(
  'ck_shift_codes_work',
  `("work_start_min" IS NULL AND "work_end_min" IS NULL) OR ("work_start_min" BETWEEN 0 AND 1439 AND "work_end_min" BETWEEN 0 AND 1440 AND "work_start_min" <> "work_end_min")`,
)
@Check(
  'ck_shift_codes_sleep',
  `("sleep_start_min" IS NULL AND "sleep_end_min" IS NULL) OR ("sleep_start_min" BETWEEN 0 AND 1439 AND "sleep_end_min" BETWEEN 1 AND 1440 AND "sleep_start_min" < "sleep_end_min")`,
)
@Check('ck_shift_codes_offset', `"sleep_day_offset" BETWEEN 0 AND 1`)
export class ShiftCode {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ type: 'text', comment: 'D · E · N · OFF · 직접(1~4자)' })
  code: string;

  @Column({ type: 'smallint', nullable: true, comment: '근무 시작(분). 근무 없는 코드면 null' })
  workStartMin: number | null;

  @Column({ type: 'smallint', nullable: true, comment: '근무 끝(분). 시작보다 작거나 같으면 다음 날' })
  workEndMin: number | null;

  @Column({ type: 'boolean', default: false, comment: '근무가 다음 날 끝남(서버가 채움)' })
  workEndsNextDay: boolean;

  @Column({ type: 'smallint', nullable: true, comment: '근무 뒤 잠 시작(분, 그날 하루 안)' })
  sleepStartMin: number | null;

  @Column({ type: 'smallint', nullable: true })
  sleepEndMin: number | null;

  @Column({ type: 'smallint', default: 0, comment: 'N 근무 → 다음 날 수면 = 1' })
  sleepDayOffset: number;

  @Column({ type: 'smallint', default: 0, comment: '보여 줄 순서' })
  sort: number;

  @Column({ type: 'timestamptz', nullable: true, comment: '근무표가 가리켜 못 지운 코드' })
  archivedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
