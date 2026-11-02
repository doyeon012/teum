import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { User } from '../users/user.entity.js';
import { Group } from './group.entity.js';

// docs/ERD.md group_members(#38). 나가면 지우지 않고 left_at(#41).
@Entity('group_members')
@Index('idx_group_members_user_id', ['userId'])
export class GroupMember {
  @PrimaryColumn({ type: 'uuid' })
  groupId: string;

  @ManyToOne(() => Group, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id', foreignKeyConstraintName: 'fk_group_members_group_id' })
  group?: Group;

  @PrimaryColumn({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'fk_group_members_user_id' })
  user?: User;

  @CreateDateColumn({ type: 'timestamptz' })
  joinedAt: Date;

  @Column({ type: 'timestamptz', nullable: true, comment: '나가면 지우지 않고 채움(#41)' })
  leftAt: Date | null;
}
