import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { apiError } from '../common/errors.js';
import { TimetablesService } from '../timetables/timetables.service.js';
import { computeGap } from './gap.js';
import { UserWeek } from './user-week.entity.js';
import type { WeekDto } from './weeks.dto.js';

@Injectable()
export class WeeksService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly timetables: TimetablesService,
  ) {}

  // 그 주 행을 없으면 만든다(기본 시간표로 틈 계산 → gap_minutes). 두 기기가 동시에 와도 PK 충돌은 DO NOTHING 뒤 SELECT(코드설계 2-1).
  // 구간·묶음은 저장하지 않고 행이 가리키는 시간표 + 그때 식사 설정으로 다시 계산 — 입력이 같아 총량은 저장값과 같다(10-23 grill Q7, 리뷰).
  async get(userId: string, weekStart: string, mealsAsGap: boolean): Promise<WeekDto> {
    const repo = this.db.getRepository(UserWeek);
    let row = await repo.findOneBy({ userId, weekStart });
    if (!row) {
      const t = await this.timetables.getDefault(userId);
      if (!t) throw apiError('NO_TIMETABLE');
      const gap = computeGap(t.blocks ?? [], mealsAsGap);
      await repo
        .createQueryBuilder()
        .insert()
        .values({ userId, weekStart, timetableId: t.id, mealsAsGap, gapMinutes: gap.gapMinutes })
        .orIgnore()
        .execute();
      row = await repo.findOneByOrFail({ userId, weekStart });
    }
    const t = await this.timetables.getById(row.timetableId);
    if (!t) throw apiError('INTERNAL', '그 주 시간표를 찾을 수 없어요');
    const gap = computeGap(t.blocks ?? [], row.mealsAsGap);
    return {
      weekStart: row.weekStart,
      timetableName: t.name,
      isRest: row.isRest,
      finalizedAt: row.finalizedAt,
      gap: { ...gap, gapMinutes: row.gapMinutes },
    };
  }

  // 회고 끝내기. 행이 없으면(시간표 없음) 아무것도 안 함 — 회고 자체는 막지 않는다.
  async markReviewed(userId: string, weekStart: string, at = new Date()): Promise<void> {
    await this.db.getRepository(UserWeek).update({ userId, weekStart }, { reviewedAt: at });
  }

  // 연속 계산용: 확정된 주의 저장 연속 + 쉬어간 주(오늘 화면 — 회고·확정은 review/facts.ts 가 같은 걸 SQL 로).
  async streakFacts(userId: string): Promise<{ stored: Map<string, number>; rest: Set<string> }> {
    const rows = (await this.db.query(
      'SELECT week_start::text AS w, is_rest, streak, finalized_at FROM user_weeks WHERE user_id = $1',
      [userId],
    )) as { w: string; is_rest: boolean; streak: number | null; finalized_at: Date | null }[];
    return {
      stored: new Map(rows.filter((r) => r.finalized_at && r.streak !== null).map((r) => [r.w, r.streak as number])),
      rest: new Set(rows.filter((r) => r.is_rest).map((r) => r.w)),
    };
  }

  // 회고 했는지(오늘 화면 진입 카드). 행이 없는 주는 Map 에 없다.
  async reviewedAt(userId: string, weekStarts: string[]): Promise<Map<string, Date | null>> {
    const rows = (await this.db.query('SELECT week_start::text AS w, reviewed_at FROM user_weeks WHERE user_id = $1 AND week_start = ANY($2::date[])', [
      userId,
      weekStarts,
    ])) as { w: string; reviewed_at: Date | null }[];
    return new Map(rows.map((r) => [r.w, r.reviewed_at]));
  }
}
