import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { periodForWeek } from '../challenges/period.js';
import { apiError } from '../common/errors.js';
import { addDays, kstDate, kstWeekStart } from '../common/kst.js';
import { msRange } from '../review/aggregate.js';
import { Plan } from './plan.entity.js';
import type { CreatePlanDto, PlanDto, PlanListDto, UpdatePlanDto } from './plans.dto.js';

const MAX_PLANS = 100;

type Row = {
  id: string;
  challenge_id: string;
  challenge_name: string;
  weekday: number;
  start_min: number;
  end_min: number;
  week_start: string | null;
};

// 틈 계획(#207, API.md plans). 틈 · 채움 · 확정 숫자와는 무관 — 보여 주기만. 한 사람의 쓰기는 users 행 잠금으로 한 줄로(겹침 검사가 새지 않게).
@Injectable()
export class PlansService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  // 그 주에 보이는 계획 = 매주 것 + 그 주만인 것. 끝낸 · 나간 챌린지 것은 뺀다.
  async list(userId: string, weekStart: string): Promise<PlanListDto> {
    const rows = await this.visible(this.db.manager, userId, weekStart);
    const done = await this.doneKeys(userId, weekStart);
    return { weekStart, plans: rows.map((r) => toDto(r, weekStart, done)) };
  }

  async create(userId: string, dto: CreatePlanDto, now = new Date()): Promise<PlanDto> {
    if (dto.startMin >= dto.endMin) throw apiError('VALIDATION', '끝이 시작보다 뒤여야 함');
    const thisWeek = kstWeekStart(now);
    const id = await this.db.transaction(async (em) => {
      await lockUser(em, userId);
      await this.checkChallenge(em, userId, dto.challengeId);
      const [{ n }] = (await em.query(`SELECT count(*)::int AS n FROM plans WHERE user_id = $1`, [userId])) as [
        { n: number },
      ];
      if (n >= MAX_PLANS) throw apiError('VALIDATION', `계획은 ${MAX_PLANS}개까지`);
      // 매주 계획은 이번 주에 보이는 것들과, 이번 주만 계획도 이번 주에 보이는 것들과 견준다
      await this.checkOverlap(em, userId, thisWeek, dto.weekday, dto.startMin, dto.endMin, null);
      const row = await em.getRepository(Plan).save({
        userId,
        challengeId: dto.challengeId,
        weekday: dto.weekday,
        startMin: dto.startMin,
        endMin: dto.endMin,
        weekStart: dto.repeats ? null : thisWeek,
      });
      return row.id;
    });
    return this.one(userId, id, thisWeek);
  }

  async update(userId: string, id: string, dto: UpdatePlanDto, now = new Date()): Promise<PlanDto> {
    const thisWeek = kstWeekStart(now);
    await this.db.transaction(async (em) => {
      await lockUser(em, userId);
      const row = await em.getRepository(Plan).findOneBy({ id, userId });
      if (!row) throw apiError('NOT_FOUND');
      const startMin = dto.startMin ?? row.startMin;
      const endMin = dto.endMin ?? row.endMin;
      if (startMin >= endMin) throw apiError('VALIDATION', '끝이 시작보다 뒤여야 함');
      if (dto.challengeId !== undefined) await this.checkChallenge(em, userId, dto.challengeId);
      await this.checkOverlap(em, userId, row.weekStart ?? thisWeek, row.weekday, startMin, endMin, id);
      await em
        .getRepository(Plan)
        .update({ id }, { startMin, endMin, ...(dto.challengeId !== undefined ? { challengeId: dto.challengeId } : {}) });
    });
    return this.one(userId, id, thisWeek);
  }

  async remove(userId: string, id: string): Promise<void> {
    const res = await this.db.getRepository(Plan).delete({ id, userId });
    if (!res.affected) throw apiError('NOT_FOUND');
  }

  private async one(userId: string, id: string, thisWeek: string): Promise<PlanDto> {
    const [row] = (await this.db.query(
      `SELECT p.id, p.challenge_id, c.name AS challenge_name, p.weekday, p.start_min, p.end_min, p.week_start::text AS week_start
         FROM plans p JOIN challenges c ON c.id = p.challenge_id WHERE p.id = $1 AND p.user_id = $2`,
      [id, userId],
    )) as Row[];
    if (!row) throw apiError('NOT_FOUND');
    const weekStart = row.week_start ?? thisWeek;
    return toDto(row, weekStart, await this.doneKeys(userId, weekStart));
  }

  private async visible(em: EntityManager, userId: string, weekStart: string): Promise<Row[]> {
    return (await em.query(
      `SELECT p.id, p.challenge_id, c.name AS challenge_name, p.weekday, p.start_min, p.end_min, p.week_start::text AS week_start
         FROM plans p
         JOIN challenges c ON c.id = p.challenge_id AND c.archived_at IS NULL
         JOIN challenge_members m ON m.challenge_id = c.id AND m.user_id = p.user_id AND m.left_at IS NULL
        WHERE p.user_id = $1 AND (p.week_start IS NULL OR p.week_start = $2::date)
        ORDER BY p.weekday, p.start_min, p.created_at`,
      [userId, weekStart],
    )) as Row[];
  }

  // 내가 참여 중이고 끝나지 않은 챌린지만. 남의 · 끝낸 · 나간 것은 있는지도 알리지 않게 404(기록과 같은 기준).
  private async checkChallenge(em: EntityManager, userId: string, challengeId: string): Promise<void> {
    const rows = (await em.query(
      `SELECT 1 FROM challenge_members m JOIN challenges c ON c.id = m.challenge_id
        WHERE m.challenge_id = $1 AND m.user_id = $2 AND m.left_at IS NULL AND c.archived_at IS NULL`,
      [challengeId, userId],
    )) as unknown[];
    if (!rows.length) throw apiError('NOT_FOUND');
  }

  private async checkOverlap(
    em: EntityManager,
    userId: string,
    weekStart: string,
    weekday: number,
    startMin: number,
    endMin: number,
    exceptId: string | null,
  ): Promise<void> {
    const rows = await this.visible(em, userId, weekStart);
    const hit = rows.some(
      (r) => r.id !== exceptId && r.weekday === weekday && r.start_min < endMin && startMin < r.end_min,
    );
    if (hit) throw apiError('PLAN_OVERLAP');
  }

  // 그 주에 끝난 기록의 '챌린지|날짜(KST)' 모음 — 계획의 done 표시용.
  private async doneKeys(userId: string, weekStart: string): Promise<Set<string>> {
    const range = periodForWeek('week', weekStart);
    const { startMs, endMs } = msRange(range.start, range.end);
    const rows = (await this.db.query(
      `SELECT m.challenge_id, r.ended_at FROM records r JOIN challenge_members m ON m.id = r.member_id
        WHERE r.user_id = $1 AND r.deleted_at IS NULL AND r.ended_at IS NOT NULL
          AND r.ended_at >= $2::timestamptz AND r.ended_at < $3::timestamptz`,
      [userId, new Date(startMs), new Date(endMs)],
    )) as { challenge_id: string; ended_at: Date }[];
    return new Set(rows.map((r) => `${r.challenge_id}|${kstDate(r.ended_at)}`));
  }
}

async function lockUser(em: EntityManager, userId: string): Promise<void> {
  await em.query(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [userId]);
}

function toDto(r: Row, weekStart: string, done: Set<string>): PlanDto {
  const date = addDays(weekStart, r.weekday);
  return {
    id: r.id,
    challengeId: r.challenge_id,
    challengeName: r.challenge_name,
    weekday: r.weekday,
    date,
    startMin: r.start_min,
    endMin: r.end_min,
    repeats: r.week_start === null,
    done: done.has(`${r.challenge_id}|${date}`),
  };
}
