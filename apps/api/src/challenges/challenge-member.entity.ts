import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { User } from '../users/user.entity.js';
import { Challenge } from './challenge.entity.js';

// docs/ERD.md challenge_members. 혼자 챌린지도 만든 사람 1명이 참여 행을 가진다 — 기록·기간 목표가 다 여기에 매달려서 그룹과 모양이 같다.
// (id, user_id) 유니크는 records 의 복합 FK 용(기록의 주인 = 참여의 주인).
@Entity('challenge_members')
@Unique('uq_challenge_members_challenge_id_user_id', ['challengeId', 'userId'])
@Unique('uq_challenge_members_id_user_id', ['id', 'userId'])
@Index('idx_challenge_members_user_id', ['userId'])
export class ChallengeMember {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  challengeId: string;

  @ManyToOne(() => Challenge, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'challenge_id' })
  challenge?: Challenge;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @CreateDateColumn({ type: 'timestamptz' })
  joinedAt: Date;

  @Column({ type: 'timestamptz', nullable: true, comment: '그룹 나가기(⑤). 혼자는 늘 null' })
  leftAt: Date | null;
}
