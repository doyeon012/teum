import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, QueryFailedError } from 'typeorm';
import { apiError } from '../common/errors.js';
import type { CategoriesDto, CategoryDto, CreateCategoryDto, TopCategoryDto, UpdateCategoryDto } from './categories.dto.js';
import { Category } from './category.entity.js';
import { DEFAULT_CATEGORIES } from './defaults.js';

// 가입 트랜잭션 안에서 부른다(auth). 이미 있으면 건너뜀(멱등) — 마이그레이션이 먼저 채운 사람·두 번 불린 경우.
export async function seedDefaultCategories(em: EntityManager, userId: string): Promise<void> {
  await em
    .createQueryBuilder()
    .insert()
    .into(Category)
    .values(DEFAULT_CATEGORIES.map((name, sort) => ({ userId, name, sort })))
    .orIgnore()
    .execute();
}

function isUnique(e: unknown, name: string): boolean {
  return e instanceof QueryFailedError && (e as QueryFailedError & { driverError?: { constraint?: string } }).driverError?.constraint === name;
}

@Injectable()
export class CategoriesService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  // 대분류(기본 순서) + 소분류(만든 순서). 숨긴 건 includeHidden 일 때만.
  async list(userId: string, includeHidden: boolean): Promise<CategoriesDto> {
    const rows = await this.db.getRepository(Category).find({ where: { userId }, order: { sort: 'ASC', createdAt: 'ASC' } });
    const tops = new Map<string, TopCategoryDto>();
    for (const r of rows) if (r.parentId === null && (includeHidden || !r.hidden)) tops.set(r.id, { ...toDto(r), children: [] });
    for (const r of rows) {
      if (r.parentId === null || (!includeHidden && r.hidden)) continue;
      tops.get(r.parentId)?.children.push(toDto(r)); // 숨긴 대분류 밑 소분류는 같이 숨음
    }
    return { categories: [...tops.values()] };
  }

  // 다른 모듈(challenges)용 — 내 카테고리인지(숨긴 것도 포함: 숨겨도 지난 챌린지 연결은 살아 있어야 해서).
  async isMine(userId: string, id: string): Promise<boolean> {
    return this.db.getRepository(Category).exists({ where: { id, userId } });
  }

  async create(userId: string, body: CreateCategoryDto): Promise<CategoryDto> {
    const repo = this.db.getRepository(Category);
    // 2단계까지만: 부모가 내 대분류여야 한다. 없거나 남의 것이면 404(있다는 것도 안 알림), 소분류면 400
    const parent = await repo.findOneBy({ id: body.parentId, userId });
    if (!parent) throw apiError('NOT_FOUND');
    if (parent.parentId !== null) throw apiError('VALIDATION', '소분류 밑에는 못 만들어요');
    try {
      const row = await repo.save(repo.create({ userId, parentId: body.parentId, name: body.name }));
      return toDto(row);
    } catch (e) {
      if (isUnique(e, 'uq_categories_sub_name')) throw apiError('CATEGORY_TAKEN');
      if (isUnique(e, 'fk_categories_user_id_parent_id')) throw apiError('NOT_FOUND'); // 없는·남의 대분류 = 404(있다는 것도 안 알림)
      throw e;
    }
  }

  async update(userId: string, id: string, body: UpdateCategoryDto): Promise<CategoryDto> {
    if (body.name === undefined && body.hidden === undefined) throw apiError('VALIDATION', '바꿀 칸이 없어요');
    const repo = this.db.getRepository(Category);
    const cur = await repo.findOneBy({ id, userId });
    if (!cur) throw apiError('NOT_FOUND');
    if (body.name !== undefined && cur.parentId === null) throw apiError('VALIDATION', '대분류 이름은 바꿀 수 없어요');
    try {
      await repo.update(cur.id, { ...(body.name !== undefined ? { name: body.name } : {}), ...(body.hidden !== undefined ? { hidden: body.hidden } : {}) });
    } catch (e) {
      if (isUnique(e, 'uq_categories_sub_name')) throw apiError('CATEGORY_TAKEN');
      throw e;
    }
    return toDto(await repo.findOneByOrFail({ id: cur.id }));
  }
  // 탈퇴(#90 A안, 11-03) — admin AccountService 가 한 트랜잭션(em)에서 부른다. 정책: 확정 숫자(user_weeks·member_periods)만 남기고 개인 내용은 지운다.
  async purgeForWithdraw(em: EntityManager, userId: string): Promise<void> {
    await em.query(`DELETE FROM categories WHERE user_id = $1`, [userId]); // 부모·자식 한 문장 — challenges.category_id 는 SET NULL
  }

}

function toDto(c: Pick<Category, 'id' | 'name' | 'hidden'>): CategoryDto {
  return { id: c.id, name: c.name, hidden: c.hidden };
}
