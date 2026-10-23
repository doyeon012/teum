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
}
