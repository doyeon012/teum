import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../users/user.entity.js';

export type InquiryKind = 'bug' | 'idea' | 'other';
export type InquiryStatus = 'open' | 'answered' | 'closed';

// docs/ERD.md inquiries. 설정 25번에서 보내고 관리자 27번에서 답한다. 소유는 admin 모듈(사용자 API 포함, 코드설계 2장).
// 기기는 X-Client 한 칸(client) — app_version 칸 대신(10-26, 로그인 기록과 같은 값). 브라우저 이름은 user_agent.
@Entity('inquiries')
@Check('ck_inquiries_kind', `"kind" IN ('bug', 'idea', 'other')`)
@Check('ck_inquiries_status', `"status" IN ('open', 'answered', 'closed')`)
@Index(['userId', 'createdAt', 'id'])
@Index(['status', 'createdAt', 'id'])
export class Inquiry {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'text', comment: 'bug · idea · other' })
  kind: InquiryKind;

  @Column({ type: 'text' })
  body: string;

  @Column({ type: 'text', nullable: true, comment: 'X-Client: ios|android|web/<버전>' })
  client: string | null;

  @Column({ type: 'text', nullable: true, comment: 'User-Agent 헤더(서버가 채움, 300자까지)' })
  userAgent: string | null;

  @Column({ type: 'text', default: 'open', comment: 'open · answered · closed' })
  status: InquiryStatus;

  @Column({ type: 'text', nullable: true })
  answer: string | null;

  @Column({ type: 'uuid', nullable: true })
  answeredBy: string | null;

  @ManyToOne(() => User, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'answered_by' })
  answerer: User | null;

  @Column({ type: 'timestamptz', nullable: true })
  answeredAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
