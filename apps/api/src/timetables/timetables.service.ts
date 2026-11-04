import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, In, IsNull } from 'typeorm';
import { apiError } from '../common/errors.js';
import { TimetableBlock } from './timetable-block.entity.js';
import { Timetable } from './timetable.entity.js';
import type { BlockInput, CreateTimetableDto, TimetableDto, UpdateTimetableDto } from './timetables.dto.js';
import { ShiftCode } from './shift-code.entity.js';
import type { ShiftCodeDto, ShiftCodeInput } from './shift-codes.dto.js';

const DAY = 1440;

// 칸끼리 봐야 하는 검사. 겹침은 막지 않는다 — 앱이 막고, 틈 계산이 한 번만 센다(10-21). weeks 미리보기도 같은 검사.
export function checkBlocks(blocks: BlockInput[]): void {
  const bad = blocks.findIndex((b) => b.endMin <= b.startMin || b.endMin - b.startMin > DAY);
  if (bad >= 0) throw apiError('VALIDATION', '끝 시각은 시작보다 뒤, 길이는 24시간 이하여야 해요', { index: bad });
}

// 비교용 문자열. 순서만 다르면 같은 시간표로 본다. 칸마다 JSON 이라 이름에 어떤 글자가 와도 다른 블록과 섞이지 않는다.
function blocksKey(blocks: Pick<BlockInput, 'weekday' | 'startMin' | 'endMin' | 'kind' | 'label'>[]): string {
  return JSON.stringify(blocks.map((b) => JSON.stringify([b.weekday, b.startMin, b.endMin, b.kind, b.label])).sort());
}

// 같은 사람의 쓰기(첫 시간표 만들기 · 기본 바꾸기 · 지우기)를 한 줄로 세운다.
// 첫 시간표는 잠글 행이 아직 없어서 users 행을 잠근다(읽지 않고 잠금만 — 풀러라 advisory lock 은 못 씀, 코드설계 2-1).
async function lockUser(em: EntityManager, userId: string): Promise<void> {
  await em.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
}

@Injectable()
export class TimetablesService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  // 교대 근무 코드(#31). 지금 쓰는 것(보관 안 된 것)을 순서대로.
  async shiftCodes(userId: string): Promise<ShiftCodeDto[]> {
    const rows = await this.db
      .getRepository(ShiftCode)
      .find({ where: { userId, archivedAt: IsNull() }, order: { sort: 'ASC', createdAt: 'ASC' } });
    return rows.map(toCodeDto);
  }

  // 다른 모듈(weeks)용 조회: 근무표가 가리키는 코드(보관됐어도 — 지난 주 틈이 바뀌지 않게). 내 것만.
  async shiftCodesByIds(userId: string, ids: string[]): Promise<Map<string, ShiftCode>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db.getRepository(ShiftCode).find({ where: { userId, id: In(ids) } });
    return new Map(rows.map((r) => [r.id, r]));
  }

  // 코드 전체 교체(#31). 보낸 것만 남긴다 — id 있으면 고치기(내 것·보관 안 된 것), 없으면 새로. 빠진 코드는 지우되,
  // 근무표가 가리키면 FK(RESTRICT)에 막혀 보관(archived_at)으로 — weeks 표를 읽지 않고 DB 가 판단(모듈 방향 지킴).
  async putShiftCodes(userId: string, list: ShiftCodeInput[]): Promise<ShiftCodeDto[]> {
    const names = list.map((x) => x.code.trim());
    if (names.some((n) => !n || n.length > 4 || /\p{Cc}/u.test(n))) throw apiError('VALIDATION', '코드는 1~4자예요');
    if (new Set(names).size !== names.length) throw apiError('VALIDATION', '같은 코드가 두 번 있어요');
    const rows = list.map((x, i) => checkCode(x, names[i], i));
    await this.db.transaction(async (em) => {
      await lockUser(em, userId);
      const repo = em.getRepository(ShiftCode);
      const cur = await repo.find({ where: { userId, archivedAt: IsNull() } });
      const keep = new Set<string>();
      for (const r of rows) {
        if (r.id) {
          if (!cur.some((c) => c.id === r.id)) throw apiError('NOT_FOUND');
          keep.add(r.id);
          await repo.update(r.id, { ...r.fields });
        } else await repo.insert({ userId, ...r.fields, archivedAt: null });
      }
      for (const c of cur.filter((c) => !keep.has(c.id))) {
        try {
          await em.query('SAVEPOINT drop_code');
          await repo.delete(c.id);
          await em.query('RELEASE SAVEPOINT drop_code');
        } catch {
          await em.query('ROLLBACK TO SAVEPOINT drop_code'); // 근무표가 가리킴 → 보관
          await repo.update(c.id, { archivedAt: new Date() });
        }
      }
    });
    return this.shiftCodes(userId);
  }

  async list(userId: string): Promise<TimetableDto[]> {
    const rows = await this.db.getRepository(Timetable).find({
      where: { userId, archivedAt: IsNull() },
      relations: { blocks: true },
      order: { createdAt: 'ASC', blocks: { weekday: 'ASC', startMin: 'ASC' } },
    });
    return rows.map(toDto);
  }

  // 다른 모듈(weeks)용 조회. 기본 시간표(블록 포함) — 없으면 null. 주 행을 만들 때 쓴다.
  async getDefault(userId: string): Promise<Timetable | null> {
    return this.db.getRepository(Timetable).findOne({
      where: { userId, isDefault: true, archivedAt: IsNull() },
      relations: { blocks: true },
    });
  }

  // 주 행이 가리키는 시간표(보관됐어도). 블록 포함.
  async getById(id: string): Promise<Timetable | null> {
    return this.db.getRepository(Timetable).findOne({ where: { id }, relations: { blocks: true } });
  }

  // 다른 모듈(weeks)용 조회. 내 것이고 보관 안 된 시간표 하나(이번 주 시간표 바꾸기, #32). 없으면 null.
  async getMineActive(userId: string, id: string): Promise<Timetable | null> {
    return this.db.getRepository(Timetable).findOne({ where: { id, userId, archivedAt: IsNull() } });
  }

  // 다른 모듈(weeks)용 조회. 보관 안 된 시간표가 하나라도 있는지.
  async hasAny(userId: string): Promise<boolean> {
    return this.db.getRepository(Timetable).exists({ where: { userId, archivedAt: IsNull() } });
  }

  // 첫 시간표면 기본. (이번 주 user_weeks.timetable_id 채우기는 weeks 모듈이 생길 때 — 주 행을 만들 때 기본 시간표를 쓴다)
  async create(userId: string, dto: CreateTimetableDto): Promise<TimetableDto> {
    checkBlocks(dto.blocks);
    return this.db.transaction(async (em) => {
      await lockUser(em, userId); // 두 기기·두 번 탭이 동시에 와도 기본은 하나
      const isDefault = !(await em.getRepository(Timetable).exists({ where: { userId, archivedAt: IsNull() } }));
      return this.insert(em, userId, dto.name ?? '평소', isDefault, dto.blocks);
    });
  }

  async update(userId: string, id: string, dto: UpdateTimetableDto): Promise<TimetableDto> {
    if (dto.blocks) checkBlocks(dto.blocks);
    return this.db.transaction(async (em) => {
      await lockUser(em, userId); // 기본 바꾸기가 지우기와 엇갈려 기본이 0개가 되지 않게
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

  // 기본 시간표는 다른 시간표가 있으면 못 지운다(먼저 다른 것을 기본으로). 하나뿐이면 지울 수 있다 → 시간표 없음 →
  // 앱이 3번으로 보내 새로 만들게 한다(설정 18번 '지우기', 10-24). 이번 주 user_weeks 는 그대로 → 다음 주부터 빠짐.
  async remove(userId: string, id: string): Promise<void> {
    await this.db.transaction(async (em) => {
      await lockUser(em, userId); // 잠근 뒤에 기본인지 본다 — 그 사이 기본이 된 것을 지우지 않게
      const repo = em.getRepository(Timetable);
      const cur = await repo.findOneBy({ id, userId, archivedAt: IsNull() });
      if (!cur) throw apiError('NOT_FOUND');
      if (cur.isDefault && (await repo.count({ where: { userId, archivedAt: IsNull() } })) > 1) {
        throw apiError('DEFAULT_TIMETABLE');
      }
      await repo.update(cur.id, { archivedAt: new Date() });
    });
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
  // 탈퇴(#90 A안, 11-03) — admin AccountService 가 한 트랜잭션(em)에서 부른다. 정책: 확정 숫자(user_weeks·member_periods)만 남기고 개인 내용은 지운다.
  // 시간표 행은 user_weeks.timetable_id 가 가리켜(NO ACTION) 못 지운다 — 블록(실제 일정)만 지우고 이름은 가린다.
  async purgeForWithdraw(em: EntityManager, userId: string): Promise<void> {
    await em.query(
      `DELETE FROM timetable_blocks WHERE timetable_id IN (SELECT id FROM timetables WHERE user_id = $1)`,
      [userId],
    );
    await em.query(`UPDATE timetables SET name = '(탈퇴 ' || left(id::text, 8) || ')' WHERE user_id = $1`, [userId]);
    await em.query(`DELETE FROM shift_codes WHERE user_id = $1`, [userId]); // 교대 근무 코드(#31) — 직접 쓴 이름·근무 시각. 근무표는 weeks 가 먼저 지움(#90)
  }
}

function toDto(t: Timetable): TimetableDto {
  const blocks = [...(t.blocks ?? [])]
    .sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin)
    .map(({ id, weekday, startMin, endMin, kind, label }) => ({ id, weekday, startMin, endMin, kind, label }));
  return { id: t.id, name: t.name, isDefault: t.isDefault, createdAt: t.createdAt, blocks };
}

function toCodeDto(c: ShiftCode): ShiftCodeDto {
  return {
    id: c.id,
    code: c.code,
    workStartMin: c.workStartMin,
    workEndMin: c.workEndMin,
    sleepStartMin: c.sleepStartMin,
    sleepEndMin: c.sleepEndMin,
    sleepDayOffset: c.sleepDayOffset,
  };
}

// 코드 한 줄 검사: 근무는 둘 다 있거나 둘 다 없음(OFF), 시작≠끝(끝 ≤ 시작이면 다음 날). 잠도 둘 다 또는 없음, 하루 안 시작 < 끝.
function checkCode(x: ShiftCodeInput, code: string, sort: number) {
  const ws = x.workStartMin ?? null;
  const we = x.workEndMin ?? null;
  const ss = x.sleepStartMin ?? null;
  const se = x.sleepEndMin ?? null;
  if ((ws === null) !== (we === null)) throw apiError('VALIDATION', '근무는 시작·끝을 같이 넣어요');
  if (ws !== null && ws === we) throw apiError('VALIDATION', '근무 시작과 끝이 같아요');
  if ((ss === null) !== (se === null)) throw apiError('VALIDATION', '근무 뒤 잠은 시작·끝을 같이 넣어요');
  if (ss !== null && se !== null && ss >= se)
    throw apiError('VALIDATION', '근무 뒤 잠은 하루 안에서 시작이 끝보다 앞이어야 해요');
  return {
    id: x.id,
    fields: {
      code,
      workStartMin: ws,
      workEndMin: we,
      workEndsNextDay: ws !== null && we !== null && we <= ws,
      sleepStartMin: ss,
      sleepEndMin: se,
      sleepDayOffset: ss === null ? 0 : (x.sleepDayOffset ?? 0),
      sort,
    },
  };
}
