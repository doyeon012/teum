import { randomInt } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryFailedError } from 'typeorm';
import { seedDefaultCategories } from '../categories/categories.service.js';
import type { ClientInfo } from '../common/client.js';
import { apiError } from '../common/errors.js';
import { User } from '../users/user.entity.js';
import { GoogleVerifier } from './google-verifier.js';
import { LinkCodes } from './link-codes.js';
import { LoginEventsService } from './login-events.service.js';
import { MAX_SINCE_LOGIN, nowSec, TokenService } from './token.service.js';

export type LoginResult = { token: string; next: 'TYPE' | 'HOME' };

@Injectable()
export class AuthService {
  private readonly log = new Logger(AuthService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly google: GoogleVerifier,
    private readonly tokens: TokenService,
    private readonly events: LoginEventsService,
    private readonly links: LinkCodes,
  ) {}

  // 성공·실패 모두 login_events 에 한 줄(관리자 29번). 누군지 아는 실패(막힘·탈퇴)는 user_id 를 넣는다.
  async loginWithGoogle(idToken: string, client: ClientInfo): Promise<LoginResult> {
    let profile;
    try {
      profile = await this.google.verify(idToken);
    } catch (e) {
      this.log.warn(`google token rejected: ${(e as Error).message}`);
      await this.events.record({ userId: null, reason: 'google_token', client });
      throw apiError('UNAUTHENTICATED', '구글 로그인을 확인하지 못했어요');
    }

    const user = await this.findOrCreate(profile.sub, profile.email, profile.name);
    if (user.disabledAt || user.deletedAt) {
      await this.events.record({ userId: user.id, reason: user.deletedAt ? 'deleted' : 'disabled', client });
      throw apiError('LOGIN_BLOCKED', user.deletedAt ? '탈퇴한 계정이에요' : undefined);
    }
    const token = await this.tokens.sign(user.id, user.tokenVersion, nowSec());
    await this.events.record({ userId: user.id, reason: null, client }); // 토큰까지 만든 뒤 성공으로
    // 시간표가 없는지(3번)는 앱이 GET /v1/timetables 로 판단한다 — auth 는 timetables 아래라 못 읽음(10-21).
    return { token, next: user.types === null ? 'TYPE' : 'HOME' };
  }

  // 앱 연결 코드 만들기(웹 설정 → '앱에 연결'). 지금 토큰 버전에 묶는다 — 그사이 '모든 기기 로그아웃'이면 코드도 무효.
  // 로그인 시각도 묶는다 — 앱 토큰은 웹 로그인의 90일 상한을 넘지 못함(#124 보안)
  issueLinkCode(user: User, authTime: number = nowSec()): { code: string; expiresAt: Date } {
    return this.links.issue(user.id, user.tokenVersion, Date.now(), authTime);
  }

  // 코드로 로그인(Expo Go 앱). 구글 로그인과 같은 응답·같은 login_events 규칙. 틀린 코드는 reason 'link_code'.
  async loginWithLinkCode(code: string, client: ClientInfo): Promise<LoginResult> {
    const entry = this.links.redeem(code);
    const user = entry ? await this.db.getRepository(User).findOneBy({ id: entry.userId }) : null;
    // 웹 로그인이 90일 상한에 닿았으면 코드도 무효(이어받을 시간이 없음 — 웹에서 구글로 다시 로그인)
    if (!entry || !user || user.tokenVersion !== entry.tokenVersion || entry.authTime + MAX_SINCE_LOGIN - 60 <= nowSec()) {
      await this.events.record({ userId: null, reason: 'link_code', client });
      throw apiError('UNAUTHENTICATED', '코드가 맞지 않거나 시간이 지났어요');
    }
    if (user.disabledAt || user.deletedAt) {
      await this.events.record({ userId: user.id, reason: user.deletedAt ? 'deleted' : 'disabled', client });
      throw apiError('LOGIN_BLOCKED', user.deletedAt ? '탈퇴한 계정이에요' : undefined);
    }
    const token = await this.tokens.sign(user.id, user.tokenVersion, entry.authTime);
    await this.events.record({ userId: user.id, reason: null, client });
    return { token, next: user.types === null ? 'TYPE' : 'HOME' };
  }

  private async findOrCreate(googleSub: string, email: string | null, name: string | null): Promise<User> {
    const repo = this.db.getRepository(User);
    const found = await repo.findOneBy({ googleSub });
    if (found) {
      // 구글 쪽 이름·이메일이 바뀌었으면 따라간다(탈퇴한 행은 건드리지 않음).
      if (!found.deletedAt && (found.email !== email || found.name !== name)) {
        await repo.update(found.id, { email, name });
        Object.assign(found, { email, name });
      }
      // 기본 대분류가 없으면 채운다(멱등, INSERT … ON CONFLICT DO NOTHING) — 배포가 겹치는 순간 옛 서버로 가입한 사람(리뷰 10-25)
      if (!found.deletedAt) await seedDefaultCategories(this.db.manager, found.id);
      return found;
    }

    // 닉네임 '틈러' + 4자리. 겹치면 다시 뽑는다. 같은 구글 계정이 동시에 가입하면 먼저 된 행을 쓴다.
    // 가입 = users 행 + 기본 대분류 11개, 한 트랜잭션(categories 이슈 10-25).
    for (let attempt = 0; attempt < 10; attempt++) {
      try {
        return await this.db.transaction(async (em) => {
          const users = em.getRepository(User);
          const user = await users.save(users.create({ googleSub, email, name, nickname: `틈러${randomInt(1000, 10000)}` }));
          await seedDefaultCategories(em, user.id);
          return user;
        });
      } catch (e) {
        const constraint = (e as QueryFailedError & { driverError?: { constraint?: string } }).driverError?.constraint;
        if (constraint === 'uq_users_nickname') continue;
        if (constraint === 'uq_users_google_sub') return repo.findOneByOrFail({ googleSub });
        throw e;
      }
    }
    throw new Error('닉네임을 10번 뽑아도 겹침');
  }
}
