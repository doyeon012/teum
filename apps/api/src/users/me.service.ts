import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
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
}
