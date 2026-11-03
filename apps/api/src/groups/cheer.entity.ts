import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ChallengeMember } from '../challenges/challenge-member.entity.js';
import { User } from '../users/user.entity.js';

export const CHEER_EMOJIS = ['👏', '🔥', '💪', '❤️'] as const;
export type CheerEmoji = (typeof CHEER_EMOJIS)[number];

// docs/ERD.md cheers(#40). 댓글 없이 이모지 4개만(기획노트 10-15). 같은 대상에게 같은 이모지 하루(KST) 한 번 — 부분 유니크 2개(ERD 제약 표).
// to_member = 그룹 카드(12번)에서 보낸 그 참여, 순위(30번)에서 보내면 null(순위 이슈에서).
@Entity('cheers')
@Index('uq_cheers_member_daily', ['fromUser', 'toMember', 'emoji', 'onDate'], {
  unique: true,
  where: '"to_member" IS NOT NULL',
})
@Index('uq_cheers_person_daily', ['fromUser', 'toUser', 'emoji', 'onDate'], {
  unique: true,
  where: '"to_member" IS NULL',
})
@Index('idx_cheers_to_user_on_date', ['toUser', 'onDate'])
@Check('ck_cheers_emoji', `"emoji" IN ('👏', '🔥', '💪', '❤️')`)
@Check('ck_cheers_not_self', `"from_user" <> "to_user"`)
export class Cheer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  fromUser: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'from_user' })
  from?: User;

  @Column({ type: 'uuid' })
  toUser: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'to_user' })
  to?: User;

  @Column({ type: 'uuid', nullable: true, comment: '그룹 카드에서 보내면 그 참여, 순위에서 보내면 null' })
  toMember: string | null;

  @ManyToOne(() => ChallengeMember, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'to_member' })
  member?: ChallengeMember;

  @Column({ type: 'text' })
  emoji: CheerEmoji;

  @Column({ type: 'date', comment: 'KST 날짜 — 하루 한 번' })
  onDate: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
