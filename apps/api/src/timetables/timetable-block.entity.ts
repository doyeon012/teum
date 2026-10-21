import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Timetable } from './timetable.entity.js';

export const BLOCK_KINDS = ['sleep', 'meal', 'fixed'] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

// docs/ERD.md timetable_blocks. 자정을 넘으면 1행 그대로(end_min 최대 2880) — 계산 때 요일 경계로 자른다(10-21).
@Entity('timetable_blocks')
@Check('ck_timetable_blocks_weekday', `"weekday" BETWEEN 0 AND 6`)
@Check(
  'ck_timetable_blocks_range',
  `"start_min" >= 0 AND "start_min" < 1440 AND "end_min" > "start_min" AND "end_min" <= 2880 AND "end_min" - "start_min" <= 1440`,
)
@Check('ck_timetable_blocks_kind', `"kind" IN ('sleep', 'meal', 'fixed')`)
@Index(['timetableId'])
export class TimetableBlock {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  timetableId: string;

  @ManyToOne(() => Timetable, (t) => t.blocks, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'timetable_id' })
  timetable?: Timetable;

  @Column({ type: 'smallint', comment: '0=월…6=일' })
  weekday: number;

  @Column({ type: 'smallint', comment: '0~1439 (KST 분)' })
  startMin: number;

  @Column({ type: 'smallint', comment: 'start_min+1~2880, 자정 넘으면 다음 날 분 그대로' })
  endMin: number;

  @Column({ type: 'text' })
  kind: BlockKind;

  @Column({ type: 'text' })
  label: string;
}
