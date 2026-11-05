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
import { User } from '../users/user.entity.js';

export const SOURCES = ['tap', 'plus', 'timer', 'edit'] as const;
export type Source = (typeof SOURCES)[number];

// docs/ERD.md records — 기록 1행. 자정·주를 넘어도 1행 그대로 저장하고 집계(review/aggregate.ts)가 기간 경계로 자른다.
// 멱등: (user_id, client_event_id). 켜진 타이머(ended_at null)는 한 사람당 하나(부분 UNIQUE) — 타이머는 ②(10-26).
// (member_id, user_id) → challenge_members(id, user_id) 복합 FK 는 마이그레이션에서 손으로(기록의 주인 = 참여의 주인).
// 주의: migration:generate 가 그 FK 를 DROP 하자고 하면 버린다(코드설계 2-6).
@Entity('records')
@Unique('uq_records_user_id_client_event_id', ['userId', 'clientEventId'])
@Index('uq_records_running_timer', ['userId'], { unique: true, where: '"ended_at" IS NULL AND "deleted_at" IS NULL' })
@Index('idx_records_member_id_started_at', ['memberId', 'startedAt'])
@Index('idx_records_user_id_ended_at', ['userId', 'endedAt'])
@Check(
  'ck_records_range',
  `"ended_at" IS NULL OR ("ended_at" >= "started_at" AND "ended_at" - "started_at" <= interval '24 hours')`,
)
@Check('ck_records_qty', `"qty" >= 1`)
@Check('ck_records_source', `"source" IN ('tap', 'plus', 'timer', 'edit')`)
export class Record {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ type: 'uuid', comment: '어느 참여(챌린지)의 기록인지' })
  memberId: string;

  @Column({ type: 'uuid', comment: '기기가 만듦 — 재전송해도 한 번만' })
  clientEventId: string;

  @Column({ type: 'timestamptz' })
  startedAt: Date;

  @Column({ type: 'timestamptz', nullable: true, comment: 'null = 켜진 타이머(⑥)' })
  endedAt: Date | null;

  @Column({ type: 'smallint', default: 1, comment: '횟수 챌린지의 개수(코테 2문제 = 2). 시간 챌린지는 1' })
  qty: number;

  @Column({ type: 'text', comment: 'tap(+N분·+n회·방금 끝) · plus · timer · edit' })
  source: Source;

  @Column({ type: 'int', default: 0, comment: '오프라인 수정 충돌: 큰 값이 이김(②)' })
  rev: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Column({
    type: 'timestamptz',
    nullable: true,
    comment: '마지막으로 끝 시각·길이를 바꾼 서버 시각(타이머 끄기·고치기). 확정은 coalesce(changed_at, created_at) <= 마감 만 셈(#124)',
  })
  changedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true, comment: '되돌리기·삭제. 30일 뒤 정리' })
  deletedAt: Date | null;
}
