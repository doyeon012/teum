import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { CategoriesService } from '../categories/categories.service.js';
import { apiError } from '../common/errors.js';
import { currentMonth, shiftMonth } from './month.js';
import { MonthlyGoal } from './monthly-goal.entity.js';
import type { CreateMonthlyGoalDto, MonthlyGoalDto, MonthlyGoalsDto, UpdateMonthlyGoalDto } from './monthly-goals.dto.js';

const MAX_PER_MONTH = 10; // 3~5개 권장(스토리보드 17). 막지는 않되 끝없이는 안 받음

// API monthly-goals(#37). 쓰기 범위: 만들기는 이번 달·다음 달, 고치기·끝냈어요·지우기는 지난달까지(월 회고를 다음 주 월요일에 열 수도 있어서).
// 더 옛날 달은 읽기만 — 지난 월 회고가 바뀌지 않게. 지우면 연결된 기간 목표의 monthly_goal_id 는 DB 가 null 로(FK SET NULL).
@Injectable()
export class MonthlyGoalsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly categories: CategoriesService,
  ) {}

  async list(userId: string, month: string): Promise<MonthlyGoalsDto> {
    const rows = await this.db.getRepository(MonthlyGoal).find({ where: { userId, month: `${month}-01` }, order: { createdAt: 'ASC' } });
    return { month, goals: rows.map(toDto) };
  }

  // 다른 모듈(challenges)용 조회: 내 목표면 그 달('YYYY-MM'), 아니면 null
  async monthOfMine(userId: string, id: string): Promise<string | null> {
    const g = await this.db.getRepository(MonthlyGoal).findOne({ where: { id, userId }, select: { month: true } });
    return g ? g.month.slice(0, 7) : null;
  }

  async create(userId: string, body: CreateMonthlyGoalDto, now = new Date()): Promise<MonthlyGoalDto> {
    const cur = currentMonth(now);
    if (body.month !== cur && body.month !== shiftMonth(cur, 1)) throw apiError('VALIDATION', '이번 달과 다음 달 목표만 만들 수 있어요');
    let src: MonthlyGoal | null = null;
    if (body.copyFrom) {
      src = await this.db.getRepository(MonthlyGoal).findOneBy({ id: body.copyFrom, userId });
      if (!src) throw apiError('NOT_FOUND');
    }
    const fields = {
      sentence: body.sentence?.trim() ?? src?.sentence ?? '',
      target: body.target !== undefined ? body.target : (src?.target ?? null),
      unit: body.unit !== undefined ? body.unit : (src?.unit ?? null),
      categoryId: body.categoryId !== undefined ? body.categoryId : (src?.categoryId ?? null),
    };
    await this.check(userId, fields);
    return this.db.transaction(async (em) => {
      await em.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]); // 개수 상한을 두 기기가 같이 넘지 않게
      const n = await em.getRepository(MonthlyGoal).count({ where: { userId, month: `${body.month}-01` } });
      if (n >= MAX_PER_MONTH) throw apiError('VALIDATION', `한 달 목표는 ${MAX_PER_MONTH}개까지예요`);
      const saved = await em.getRepository(MonthlyGoal).save({ userId, month: `${body.month}-01`, ...fields, doneAt: null });
      return toDto(saved);
    });
  }

  async update(userId: string, id: string, body: UpdateMonthlyGoalDto, now = new Date()): Promise<MonthlyGoalDto> {
    const repo = this.db.getRepository(MonthlyGoal);
    const g = await this.writable(userId, id, now);
    const next = {
      sentence: body.sentence !== undefined ? body.sentence.trim() : g.sentence,
      target: body.target !== undefined ? body.target : g.target,
      unit: body.unit !== undefined ? body.unit : g.unit,
      categoryId: body.categoryId !== undefined ? body.categoryId : g.categoryId,
    };
    if (body.target === null) next.unit = null; // 숫자를 없애면 단위도
    await this.check(userId, next);
    const doneAt = body.done === undefined ? g.doneAt : body.done ? (g.doneAt ?? now) : null;
    await repo.update(g.id, { ...next, doneAt });
    return toDto({ ...g, ...next, doneAt });
  }

  async remove(userId: string, id: string, now = new Date()): Promise<void> {
    const g = await this.writable(userId, id, now);
    await this.db.getRepository(MonthlyGoal).delete(g.id);
  }

  // 탈퇴(#90 A안) — admin AccountService 가 한 트랜잭션(em)에서. 문장은 개인 내용이라 지운다(연결은 FK 가 null 로)
  async purgeForWithdraw(em: EntityManager, userId: string): Promise<void> {
    await em.query('DELETE FROM monthly_goals WHERE user_id = $1', [userId]);
  }

  private async writable(userId: string, id: string, now: Date): Promise<MonthlyGoal> {
    const g = await this.db.getRepository(MonthlyGoal).findOneBy({ id, userId });
    if (!g) throw apiError('NOT_FOUND');
    const cur = currentMonth(now);
    const m = g.month.slice(0, 7);
    if (m < shiftMonth(cur, -1)) throw apiError('VALIDATION', '지난 달 목표는 바꿀 수 없어요');
    return g;
  }

  private async check(userId: string, f: { sentence: string; target: number | null; unit: string | null; categoryId: string | null }): Promise<void> {
    if (!f.sentence || f.sentence.length > 60 || /\p{Cc}/u.test(f.sentence)) throw apiError('VALIDATION', '목표 문장은 1~60자예요');
    if ((f.target === null) !== (f.unit === null)) throw apiError('VALIDATION', '숫자를 쓰면 시간·횟수 중 하나를 골라 주세요');
    if (f.categoryId && !(await this.categories.isMine(userId, f.categoryId))) throw apiError('NOT_FOUND');
  }
}

function toDto(g: MonthlyGoal): MonthlyGoalDto {
  return { id: g.id, month: g.month.slice(0, 7), sentence: g.sentence, target: g.target, unit: g.unit, categoryId: g.categoryId, doneAt: g.doneAt };
}
