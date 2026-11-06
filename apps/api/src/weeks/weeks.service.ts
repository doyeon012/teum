import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull, type EntityManager } from 'typeorm';
import { apiError } from '../common/errors.js';
import { TimetablesService } from '../timetables/timetables.service.js';
import { addDays } from '../common/kst.js';
import { computeGap, type GapException } from './gap.js';
import { shiftExceptions } from './shifts.js';
import { WeekShift } from './week-shift.entity.js';
import { UserWeek } from './user-week.entity.js';
import { WeekException } from './week-exception.entity.js';
import type { WeekDto, WeekExceptionDto, WeekShiftDto } from './weeks.dto.js';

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
      const sh = await this.shiftsOf(userId, weekStart);
      const gap = computeGap(t.blocks ?? [], mealsAsGap, [
        ...toGap(await this.exceptionsOf(userId, weekStart), weekStart),
        ...sh.ex,
      ]);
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
    const exceptions = await this.exceptionsOf(userId, row.weekStart);
    const shifts = await this.shiftsOf(userId, row.weekStart); // 근무표(#31) — 근무·근무 뒤 잠을 바빠요 구간으로
    const gap = computeGap(t.blocks ?? [], row.mealsAsGap, [...toGap(exceptions, row.weekStart), ...shifts.ex]);
    // 확정 전이면 예외가 바뀐 만큼 저장 틈(순위 분모·확정 크론이 읽음)도 맞춘다. 확정 뒤엔 저장값 그대로(#30)
    if (!row.finalizedAt && gap.gapMinutes !== row.gapMinutes) {
      await repo.update({ userId, weekStart: row.weekStart, finalizedAt: IsNull() }, { gapMinutes: gap.gapMinutes });
      row.gapMinutes = gap.gapMinutes;
    }
    return {
      weekStart: row.weekStart,
      timetableId: t.id,
      timetableName: t.name,
      isRest: row.isRest,
      adjustDismissed: row.adjustDismissed,
      plainGapMinutes: exceptions.length
        ? computeGap(t.blocks ?? [], row.mealsAsGap, shifts.ex).gapMinutes
        : gap.gapMinutes, // 근무표는 기준에 포함 — 예외만 뺀 틈
      shifts: shifts.list,
      finalizedAt: row.finalizedAt,
      gap: { ...gap, gapMinutes: row.gapMinutes },
      exceptions,
    };
  }

  // 그 주 예외(날짜·시각 순)
  async exceptionsOf(userId: string, weekStart: string): Promise<WeekExceptionDto[]> {
    const rows = (await this.db.query(
      `SELECT on_date::text AS date, start_min, end_min, label, removes FROM week_exceptions
        WHERE user_id = $1 AND on_date BETWEEN $2::date AND $2::date + 6 ORDER BY on_date, start_min`,
      [userId, weekStart],
    )) as { date: string; start_min: number; end_min: number; label: string; removes: boolean }[];
    return rows.map((r) => ({
      date: r.date,
      startMin: r.start_min,
      endMin: r.end_min,
      label: r.label,
      removes: r.removes,
    }));
  }

  // 이번 주만 다른 일정 통째로 바꾸기(#30). 이번 주만(컨트롤러), 확정된 주는 막음. 같은 사람 동시 저장은 users 행 잠금으로 한 줄로(코드설계 2-1)
  async putExceptions(
    userId: string,
    weekStart: string,
    mealsAsGap: boolean,
    list: WeekExceptionDto[],
  ): Promise<WeekDto> {
    for (const x of list) {
      // 없는 날짜(11-31)는 정규식을 통과해 DB 에서 500 이 나서 직접 확인, 이름은 다듬은 뒤 길이·제어 문자(리뷰 11-02)
      if (addDays(x.date, 0) !== x.date || x.date < weekStart || x.date > addDays(weekStart, 6))
        throw apiError('VALIDATION', '그 주 날짜만 넣을 수 있어요');
      if (x.endMin <= x.startMin) throw apiError('VALIDATION', '끝은 시작보다 뒤여야 해요');
      x.label = x.label.trim();
      if (!x.label || x.label.length > 20 || /\p{Cc}/u.test(x.label)) throw apiError('VALIDATION', '이름은 1~20자예요');
    }
    const shiftEx = (await this.shiftsOf(userId, weekStart)).ex;
    await this.db.transaction(async (em) => {
      await em.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
      const [w] = (await em.query('SELECT finalized_at FROM user_weeks WHERE user_id = $1 AND week_start = $2', [
        userId,
        weekStart,
      ])) as { finalized_at: Date | null }[];
      if (w?.finalized_at) throw apiError('PERIOD_FINALIZED');
      await em.query(`DELETE FROM week_exceptions WHERE user_id = $1 AND on_date BETWEEN $2::date AND $2::date + 6`, [
        userId,
        weekStart,
      ]);
      if (list.length)
        await em
          .getRepository(WeekException)
          .insert(
            list.map((x) => ({
              userId,
              onDate: x.date,
              startMin: x.startMin,
              endMin: x.endMin,
              label: x.label,
              removes: x.removes,
            })),
          );
      // 저장 틈도 같은 트랜잭션·잠금 안에서(두 기기 동시 저장 · 커밋 뒤 실패로 옛 값이 남지 않게, 리뷰 11-02). 행이 없으면 아래 get 이 만든다
      const [row] = (await em.query(
        'SELECT timetable_id, meals_as_gap FROM user_weeks WHERE user_id = $1 AND week_start = $2',
        [userId, weekStart],
      )) as { timetable_id: string; meals_as_gap: boolean }[];
      if (row) {
        const t = await this.timetables.getById(row.timetable_id);
        const gap = computeGap(t?.blocks ?? [], row.meals_as_gap, [...toGap(list, weekStart), ...shiftEx]);
        await em.query(
          'UPDATE user_weeks SET gap_minutes = $3 WHERE user_id = $1 AND week_start = $2 AND finalized_at IS NULL',
          [userId, weekStart, gap.gapMinutes],
        );
      }
    });
    return this.get(userId, weekStart, mealsAsGap);
  }

  // 그 주 근무표(#31): 그 주 날짜의 코드 + 지난 주 일요일(밤 근무·근무 뒤 잠이 월요일로 넘어와서). 코드는 보관됐어도 읽는다.
  async shiftsOf(userId: string, weekStart: string): Promise<{ list: WeekShiftDto[]; ex: GapException[] }> {
    const rows = (await this.db.query(
      `SELECT on_date::text AS date, shift_code_id FROM week_shifts WHERE user_id = $1 AND on_date BETWEEN $2::date - 1 AND $2::date + 6 ORDER BY on_date`,
      [userId, weekStart],
    )) as { date: string; shift_code_id: string }[];
    if (rows.length === 0) return { list: [], ex: [] };
    const codes = await this.timetables.shiftCodesByIds(userId, [...new Set(rows.map((r) => r.shift_code_id))]);
    const known = rows.filter((r) => codes.has(r.shift_code_id));
    return {
      list: known
        .filter((r) => r.date >= weekStart)
        .map((r) => ({ date: r.date, codeId: r.shift_code_id, code: codes.get(r.shift_code_id)!.code })),
      ex: shiftExceptions(
        known.map((r) => ({ date: r.date, code: codes.get(r.shift_code_id)! })),
        weekStart,
      ),
    };
  }

  // 이번 주 근무표 통째로 바꾸기(#31). 날짜마다 코드 하나(없으면 시간표대로). 이번 주만(컨트롤러), 확정된 주 409, 지금 쓰는 내 코드만(404).
  // 저장 뒤 get 이 틈을 다시 계산해 저장 틈도 맞춘다(확정 전만). 같은 사람 동시 쓰기는 users 행 잠금.
  async putShifts(
    userId: string,
    weekStart: string,
    mealsAsGap: boolean,
    list: { date: string; codeId: string }[],
  ): Promise<WeekDto> {
    for (const x of list) {
      if (addDays(x.date, 0) !== x.date || x.date < weekStart || x.date > addDays(weekStart, 6))
        throw apiError('VALIDATION', '그 주 날짜만 넣을 수 있어요');
    }
    if (new Set(list.map((x) => x.date)).size !== list.length) throw apiError('VALIDATION', '하루에 코드 하나예요');
    const active = new Set((await this.timetables.shiftCodes(userId)).map((c) => c.id));
    if (list.some((x) => !active.has(x.codeId))) throw apiError('NOT_FOUND', '근무 코드를 찾을 수 없어요');
    await this.get(userId, weekStart, mealsAsGap); // 행이 없으면 먼저(시간표 없으면 409)
    await this.db.transaction(async (em) => {
      await em.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
      const [w] = (await em.query('SELECT finalized_at FROM user_weeks WHERE user_id = $1 AND week_start = $2', [
        userId,
        weekStart,
      ])) as {
        finalized_at: Date | null;
      }[];
      if (w?.finalized_at) throw apiError('PERIOD_FINALIZED');
      await em.query('DELETE FROM week_shifts WHERE user_id = $1 AND on_date BETWEEN $2::date AND $2::date + 6', [
        userId,
        weekStart,
      ]);
      if (list.length)
        await em.getRepository(WeekShift).insert(list.map((x) => ({ userId, onDate: x.date, shiftCodeId: x.codeId })));
    });
    // 일요일 밤 근무·근무 뒤 잠은 다음 주 월요일로 넘어간다 — 다음 주 행이 이미 있으면(다음 주 틈 보기) 그 저장 틈도 지금 맞춘다(#124).
    // 안 그러면 다음 주에 앱을 안 열 때 순위 분모·확정 크론이 옛 틈을 읽는다
    const next = addDays(weekStart, 7);
    if (await this.db.getRepository(UserWeek).existsBy({ userId, weekStart: next })) await this.get(userId, next, mealsAsGap);
    return this.get(userId, weekStart, mealsAsGap);
  }

  // 이번 주 시간표 바꾸기(#32). 행이 없으면 get 이 기본으로 먼저 만들고, 바꾼 뒤 get 이 틈을 다시 계산해 저장 틈도 맞춘다(확정 전만).
  // 식사 설정은 그 주 행의 스냅샷 그대로. 같은 사람 동시 쓰기는 users 행 잠금.
  async setTimetable(userId: string, weekStart: string, mealsAsGap: boolean, timetableId: string): Promise<WeekDto> {
    const t = await this.timetables.getMineActive(userId, timetableId);
    if (!t) throw apiError('NOT_FOUND', '시간표를 찾을 수 없어요');
    await this.get(userId, weekStart, mealsAsGap);
    await this.db.transaction(async (em) => {
      await em.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
      const [w] = (await em.query('SELECT finalized_at FROM user_weeks WHERE user_id = $1 AND week_start = $2', [
        userId,
        weekStart,
      ])) as {
        finalized_at: Date | null;
      }[];
      if (w?.finalized_at) throw apiError('PERIOD_FINALIZED');
      await em.query('UPDATE user_weeks SET timetable_id = $3 WHERE user_id = $1 AND week_start = $2', [
        userId,
        weekStart,
        t.id,
      ]);
    });
    return this.get(userId, weekStart, mealsAsGap);
  }

  // 쉬어가기 켜기/끄기(#34). 저장은 user_weeks.is_rest 한 곳 — 연속·그룹·확정·달 목표는 이 칸을 읽는다. 다음 주는 새 행이라 자동 복귀.
  // 행이 없으면 get 이 먼저 만든다(시간표 없으면 409 NO_TIMETABLE). 확정된 주는 막음, 같은 사람 동시 쓰기는 users 행 잠금(코드설계 2-1).
  async setRest(userId: string, weekStart: string, mealsAsGap: boolean, on: boolean): Promise<WeekDto> {
    await this.get(userId, weekStart, mealsAsGap);
    await this.db.transaction(async (em) => {
      await em.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
      const [w] = (await em.query('SELECT finalized_at FROM user_weeks WHERE user_id = $1 AND week_start = $2', [
        userId,
        weekStart,
      ])) as {
        finalized_at: Date | null;
      }[];
      if (w?.finalized_at) throw apiError('PERIOD_FINALIZED');
      await em.query('UPDATE user_weeks SET is_rest = $3 WHERE user_id = $1 AND week_start = $2', [
        userId,
        weekStart,
        on,
      ]);
    });
    return this.get(userId, weekStart, mealsAsGap);
  }

  // 목표 조정 제안에 '그대로'(#33) — 그 주엔 다시 안 묻는다. 행은 /today 가 이미 만들어 둔 상태.
  async dismissAdjust(userId: string, weekStart: string): Promise<void> {
    await this.db.getRepository(UserWeek).update({ userId, weekStart }, { adjustDismissed: true });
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
    const rows = (await this.db.query(
      'SELECT week_start::text AS w, reviewed_at FROM user_weeks WHERE user_id = $1 AND week_start = ANY($2::date[])',
      [userId, weekStarts],
    )) as { w: string; reviewed_at: Date | null }[];
    return new Map(rows.map((r) => [r.w, r.reviewed_at]));
  }
  // 탈퇴(#90 A안, 11-03) — admin AccountService 가 한 트랜잭션(em)에서 부른다. 정책: 확정 숫자(user_weeks·member_periods)만 남기고 개인 내용은 지운다.
  async purgeForWithdraw(em: EntityManager, userId: string): Promise<void> {
    await em.query(`DELETE FROM week_exceptions WHERE user_id = $1`, [userId]); // '병원' 같은 일정 이름. user_weeks(확정 숫자)는 남김
    await em.query(`DELETE FROM week_shifts WHERE user_id = $1`, [userId]); // 근무표(#31) — 개인 일정
  }
}

// 날짜 예외 → 그 주 요일 기준(gap.ts 입력)
function toGap(list: WeekExceptionDto[], weekStart: string): GapException[] {
  const w0 = Date.parse(`${weekStart}T00:00:00Z`);
  return list.map((x) => ({
    weekday: Math.round((Date.parse(`${x.date}T00:00:00Z`) - w0) / 86_400_000),
    startMin: x.startMin,
    endMin: x.endMin,
    removes: x.removes,
  }));
}
