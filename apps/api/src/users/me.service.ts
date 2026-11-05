import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, QueryFailedError, Repository } from 'typeorm';
import { apiError } from '../common/errors.js';
import { User } from './user.entity.js';
import type { MeDto, UpdateMeDto } from './me.dto.js';

@Injectable()
export class MeService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  toDto(u: User): MeDto {
    const { id, name, email, nickname, hideFromRanking, types, customType, mealsAsGap, role } = u;
    return { id, name, email, nickname, hideFromRanking, types: types as MeDto['types'], customType, mealsAsGap, role };
  }

  async update(user: User, dto: UpdateMeDto): Promise<MeDto> {
    const patch: Partial<User> = {};
    if (dto.types !== undefined) {
      patch.types = dto.types;
      // 'custom' 을 뺐으면 직접 적은 이름도 지운다
      if (!dto.types.includes('custom')) patch.customType = null;
    }
    if (dto.customType !== undefined) {
      const types = dto.types ?? user.types ?? [];
      patch.customType = types.includes('custom') && dto.customType ? dto.customType : null;
    }
    if (dto.mealsAsGap !== undefined) patch.mealsAsGap = dto.mealsAsGap;
    if (dto.hideFromRanking !== undefined) patch.hideFromRanking = dto.hideFromRanking;
    if (dto.nickname !== undefined) patch.nickname = dto.nickname;

    if (Object.keys(patch).length === 0) return this.toDto(user);

    try {
      await this.users.update(user.id, patch);
    } catch (e) {
      const constraint = (e as QueryFailedError & { driverError?: { constraint?: string } }).driverError?.constraint;
      if (constraint === 'uq_users_nickname') throw apiError('NICKNAME_TAKEN');
      throw e;
    }
    return this.toDto(Object.assign(user, patch));
  }

  // 모든 기기에서 로그아웃(API me): token_version +1 → 가드가 모든 옛 토큰을 401 로. 푸시 구독 삭제는 같은 트랜잭션에서 admin AccountService 가(#124).
  async logoutAllTx(em: EntityManager, userId: string): Promise<void> {
    await em.getRepository(User).increment({ id: userId }, 'tokenVersion', 1);
  }

  // 탈퇴(API me · 기획노트 정책 '탈퇴'): 이름·이메일 null, 닉네임 "나간 사람", deleted_at. 토큰도 전부 끊는다.
  // 같은 구글 계정으로 다시 로그인하면 403 LOGIN_BLOCKED '탈퇴한 계정'(auth.service). 시간표·확정 숫자(user_weeks)는 남긴다.
  // 진입점은 위 모듈(groups 의 AccountService, #41) — 그룹 정리와 한 트랜잭션이어야 하는데 users 는 맨 아래라 groups 를 못 불러서.
  // 이미 탈퇴했으면 false(두 기기에서 동시에 눌러도 한 번만).
  async withdrawTx(em: EntityManager, userId: string): Promise<boolean> {
    const repo = em.getRepository(User);
    const cur = await repo.findOne({ where: { id: userId }, lock: { mode: 'pessimistic_write' } });
    if (!cur || cur.deletedAt) return false;
    await repo.update(cur.id, {
      name: null,
      email: null,
      customType: null, // 직접 쓴 유형(직업 등) — 개인 내용(#90 리뷰)
      types: null, // 고른 유형(학생·부모·교대…) — 사람을 짐작할 수 있는 개인 내용(#90 점검)
      nickname: `나간 사람 ${cur.id}`, // 닉네임은 unique 라 id 를 붙인다(조각이면 겹칠 수 있음). 화면엔 "나간 사람"으로만
      deletedAt: new Date(),
      tokenVersion: cur.tokenVersion + 1,
    });
    return true;
  }
}
