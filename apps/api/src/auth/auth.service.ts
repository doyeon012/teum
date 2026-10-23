import { randomInt } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryFailedError } from 'typeorm';
import { apiError } from '../common/errors.js';
import { User } from '../users/user.entity.js';
import { GoogleVerifier } from './google-verifier.js';
import { nowSec, TokenService } from './token.service.js';

export type LoginResult = { token: string; next: 'TYPE' | 'HOME' };

@Injectable()
export class AuthService {
  private readonly log = new Logger(AuthService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly google: GoogleVerifier,
    private readonly tokens: TokenService,
  ) {}

  async loginWithGoogle(idToken: string): Promise<LoginResult> {
    let profile;
    try {
      profile = await this.google.verify(idToken);
    } catch (e) {
      this.log.warn(`google token rejected: ${(e as Error).message}`);
      throw apiError('UNAUTHENTICATED', '구글 로그인을 확인하지 못했어요');
    }

    const user = await this.findOrCreate(profile.sub, profile.email, profile.name);
    if (user.disabledAt) throw apiError('LOGIN_BLOCKED');
    if (user.deletedAt) throw apiError('LOGIN_BLOCKED', '탈퇴한 계정이에요');

    const token = await this.tokens.sign(user.id, user.tokenVersion, nowSec());
    // 시간표가 없는지(3번)는 앱이 GET /v1/timetables 로 판단한다 — auth 는 timetables 아래라 못 읽음(10-21).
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
      return found;
    }

    // 닉네임 '틈러' + 4자리. 겹치면 다시 뽑는다. 같은 구글 계정이 동시에 가입하면 먼저 된 행을 쓴다.
    for (let attempt = 0; attempt < 10; attempt++) {
      try {
        return await repo.save(repo.create({ googleSub, email, name, nickname: `틈러${randomInt(1000, 10000)}` }));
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
