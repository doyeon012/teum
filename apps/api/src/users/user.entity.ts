import { Check, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

// docs/ERD.md users. 칼럼은 ERD 그대로 처음부터 다 둔다(뒤에서 하나씩 늘리지 않게).
@Entity('users')
@Check('ck_users_role', `"role" IN ('user', 'admin')`)
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text', unique: true })
  googleSub: string;

  @Column({ type: 'text', nullable: true, comment: '탈퇴 시 삭제' })
  email: string | null;

  @Column({ type: 'text', nullable: true, comment: '탈퇴 시 삭제' })
  name: string | null;

  @Column({ type: 'text', unique: true, comment: "순위에 보이는 이름. 가입 때 '틈러1234'" })
  nickname: string;

  @Column({ type: 'int', default: 0, comment: '모든 기기 로그아웃 때 +1, JWT 와 비교' })
  tokenVersion: number;

  @Column({ type: 'boolean', default: false })
  hideFromRanking: boolean;

  @Column({ type: 'text', array: true, nullable: true, comment: 'null = 아직 안 고름(온보딩 2번)' })
  types: string[] | null;

  @Column({ type: 'text', nullable: true })
  customType: string | null;

  @Column({ type: 'boolean', default: false })
  mealsAsGap: boolean;

  @Column({ type: 'text', default: 'user' })
  role: 'user' | 'admin';

  @Column({ type: 'int', default: 0 })
  bestStreak: number;

  @Column({ type: 'timestamptz', nullable: true, comment: '하루 1번만 갱신(KST)' })
  lastSeenAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz', nullable: true, comment: '관리자가 로그인 막음' })
  disabledAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
