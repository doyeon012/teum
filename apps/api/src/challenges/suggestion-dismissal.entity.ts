import { Check, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { User } from '../users/user.entity.js';

// docs/ERD.md suggestion_dismissals(#35) — '괜찮아요'. 주마다 키가 새로라 다음 주엔 다시 뜰 수 있다. 이유는 안 묻는다.
// 키: 'suggest:<후보 key>'(앱 제안) · 'invite:<challenge_id>'(그룹 초대 띠 — 그 이슈에서)
@Entity('suggestion_dismissals')
@Check('ck_suggestion_dismissals_key', `char_length("suggestion_key") BETWEEN 1 AND 80`)
export class SuggestionDismissal {
  @PrimaryColumn({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @PrimaryColumn({ type: 'text' })
  suggestionKey: string;

  @PrimaryColumn({ type: 'date', comment: 'KST 월요일' })
  weekStart: string;
}
