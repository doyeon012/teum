import { Check, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { User } from '../users/user.entity.js';

// docs/ERD.md groups(#38). 2~10명(정원은 참여 때 이 행을 FOR UPDATE 로 잠그고 셈). 목표는 그룹이어도 각자.
@Entity('groups')
@Unique('uq_groups_invite_code', ['inviteCode'])
@Check('ck_groups_name', `char_length("name") BETWEEN 1 AND 20`)
export class Group {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  ownerId: string;

  @ManyToOne(() => User, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'owner_id', foreignKeyConstraintName: 'fk_groups_owner_id' })
  owner?: User;

  @Column({ type: 'text' })
  name: string;

  @Column({ type: 'text', comment: '난수 base32 10자 — 다시 만들면 옛 링크는 바로 막힘' })
  inviteCode: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  closedAt: Date | null;
}
