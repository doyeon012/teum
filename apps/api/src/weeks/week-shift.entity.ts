import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { ShiftCode } from '../timetables/shift-code.entity.js';
import { User } from '../users/user.entity.js';

// docs/ERD.md week_shifts(#31) — 이번 주 근무표. 날짜마다 코드 하나(없으면 행 없음 = 시간표대로). 반복 주기는 확장(지금은 주마다).
@Entity('week_shifts')
export class WeekShift {
  @PrimaryColumn({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @PrimaryColumn({ type: 'date', comment: 'KST 날짜' })
  onDate: string;

  @Column({ type: 'uuid' })
  shiftCodeId: string;

  @ManyToOne(() => ShiftCode, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'shift_code_id' })
  shiftCode?: ShiftCode;
}
