import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { User } from '../users/user.entity.js';

// docs/ERD.md categories. 대분류(parent_id null) › 소분류 2단계, 사람마다 자기 것. 지우지 않고 숨긴다(지난 회고 합계 보호).
// 같은 이름 중복 없음: 대분류는 (user_id, name), 소분류는 (user_id, parent_id, name) 부분 유니크 2개(ERD 제약 표).
// 남의 대분류 밑에 못 붙임: (user_id, parent_id) → (user_id, id) 복합 FK — 마이그레이션에서 손으로(엔티티엔 관계 없음).
// 주의: migration:generate 가 이 FK 를 DROP 하자고 하면 그 줄은 버린다(코드설계 2-6).
@Entity('categories')
@Unique('uq_categories_user_id_id', ['userId', 'id'])
@Index('uq_categories_top_name', ['userId', 'name'], { unique: true, where: '"parent_id" IS NULL' })
@Index('uq_categories_sub_name', ['userId', 'parentId', 'name'], { unique: true, where: '"parent_id" IS NOT NULL' })
export class Category {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ type: 'uuid', nullable: true, comment: 'null = 대분류. 같은 사람 것만' })
  parentId: string | null;

  @Column({ type: 'text' })
  name: string;

  @Column({ type: 'boolean', default: false, comment: '지우지 않고 숨김' })
  hidden: boolean;

  @Column({ type: 'smallint', default: 0, comment: '기본 11개의 순서. 소분류는 만든 순서(created_at)' })
  sort: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
