import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, IsNull } from 'typeorm';
import { apiError } from '../common/errors.js';
import { TimetableBlock } from './timetable-block.entity.js';
import { Timetable } from './timetable.entity.js';
import type { BlockInput, CreateTimetableDto, TimetableDto, UpdateTimetableDto } from './timetables.dto.js';

const DAY = 1440;

// 칸끼리 봐야 하는 검사. 겹침은 막지 않는다 — 앱이 막고, 틈 계산이 한 번만 센다(10-21).
function checkBlocks(blocks: BlockInput[]): void {
  const bad = blocks.findIndex((b) => b.endMin <= b.startMin || b.endMin - b.startMin > DAY);
  if (bad >= 0) throw apiError('VALIDATION', '끝 시각은 시작보다 뒤, 길이는 24시간 이하여야 해요', { index: bad });
}

// 요일·시각 순으로 늘어놓은 비교용 문자열. 순서만 다르면 같은 시간표로 본다.
function blocksKey(blocks: Pick<BlockInput, 'weekday' | 'startMin' | 'endMin' | 'kind' | 'label'>[]): string {
  return blocks
    .map((b) => [b.weekday, b.startMin, b.endMin, b.kind, b.label].join('|'))
    .sort()
    .join('\n');
}

@Injectable()
export class TimetablesService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async list(userId: string): Promise<TimetableDto[]> {
    const rows = await this.db.getRepository(Timetable).find({
      where: { userId, archivedAt: IsNull() },
      relations: { blocks: true },
      order: { createdAt: 'ASC', blocks: { weekday: 'ASC', startMin: 'ASC' } },
    });
    return rows.map(toDto);
  }

  // 다른 모듈(auth·weeks)용 조회. 보관 안 된 시간표가 하나라도 있는지.
  async hasAny(userId: string): Promise<boolean> {
    return this.db.getRepository(Timetable).exists({ where: { userId, archivedAt: IsNull() } });
  }

  // 첫 시간표면 기본. (이번 주 user_weeks.timetable_id 채우기는 weeks 모듈이 생길 때 — 주 행을 만들 때 기본 시간표를 쓴다)
  async create(userId: string, dto: CreateTimetableDto): Promise<TimetableDto> {
    checkBlocks(dto.blocks);
    return this.db.transaction(async (em) => {
      const isDefault = !(await em.getRepository(Timetable).exists({ where: { userId, archivedAt: IsNull() } }));
      return this.insert(em, userId, dto.name ?? '평소', isDefault, dto.blocks);
    });
  }

  async update(userId: string, id: string, dto: UpdateTimetableDto): Promise<TimetableDto> {
    if (dto.blocks) checkBlocks(dto.blocks);
    return this.db.transaction(async (em) => {
      const repo = em.getRepository(Timetable);
      // 행을 먼저 잠근다(두 기기가 동시에 고쳐도 새 행이 둘 생기지 않게). FOR UPDATE 는 LEFT JOIN 과 같이 못 써서 블록은 따로.
      const cur = await repo.findOne({
        where: { id, userId, archivedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      if (!cur) throw apiError('NOT_FOUND');
      cur.blocks = await em.getRepository(TimetableBlock).findBy({ timetableId: cur.id });

      if (dto.isDefault && !cur.isDefault) {
        await repo.update({ userId, isDefault: true, archivedAt: IsNull() }, { isDefault: false });
        cur.isDefault = true;
      }
      const name = dto.name ?? cur.name;

      // 블록이 바뀌면 새 행. 이번 주 user_weeks 는 옛 id 를 그대로 가리켜 "다음 주부터" 반영된다.
      if (dto.blocks && blocksKey(dto.blocks) !== blocksKey(cur.blocks ?? [])) {
        await repo.update(cur.id, { archivedAt: new Date(), isDefault: false });
        return this.insert(em, userId, name, cur.isDefault, dto.blocks);
      }

      await repo.update(cur.id, { name, isDefault: cur.isDefault });
      return toDto({ ...cur, name });
    });
  }

  // 기본 시간표는 못 지운다(먼저 다른 것을 기본으로). 이번 주 user_weeks 는 그대로 → 다음 주부터 빠짐.
  async remove(userId: string, id: string): Promise<void> {
    const repo = this.db.getRepository(Timetable);
    const cur = await repo.findOneBy({ id, userId, archivedAt: IsNull() });
    if (!cur) throw apiError('NOT_FOUND');
    if (cur.isDefault) throw apiError('DEFAULT_TIMETABLE');
    await repo.update(cur.id, { archivedAt: new Date() });
  }

  private async insert(
    em: EntityManager,
    userId: string,
    name: string,
    isDefault: boolean,
    blocks: BlockInput[],
  ): Promise<TimetableDto> {
    const t = await em.getRepository(Timetable).save({ userId, name, isDefault, archivedAt: null });
    const saved = blocks.length
      ? await em.getRepository(TimetableBlock).save(blocks.map((b) => ({ ...b, timetableId: t.id })))
      : [];
    return toDto({ ...t, blocks: saved });
  }
}

function toDto(t: Timetable): TimetableDto {
  const blocks = [...(t.blocks ?? [])]
    .sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin)
    .map(({ id, weekday, startMin, endMin, kind, label }) => ({ id, weekday, startMin, endMin, kind, label }));
  return { id: t.id, name: t.name, isDefault: t.isDefault, createdAt: t.createdAt, blocks };
}
