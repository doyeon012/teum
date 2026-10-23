import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../users/user.entity.js';
import { TimetableBlock } from './timetable-block.entity.js';

// docs/ERD.md timetables. 블록이 바뀌면 새 행, 옛 행은 archived_at(이번 주는 옛 행 그대로 → 다음 주부터).
@Entity('timetables')
@Index('uq_timetables_default_user', ['userId'], { unique: true, where: '"is_default" AND "archived_at" IS NULL' })
@Index(['userId'])
export class Timetable {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ type: 'text', comment: '평소, 시험 기간, 방학' })
  name: string;

  @Column({ type: 'boolean', default: false })
  isDefault: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz', nullable: true, comment: '고치면 새 행, 옛 행은 보관' })
  archivedAt: Date | null;

  @OneToMany(() => TimetableBlock, (b) => b.timetable)
  blocks?: TimetableBlock[];
}
