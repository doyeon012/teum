import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, IsNull, QueryFailedError } from 'typeorm';
import { ChallengeMember } from '../challenges/challenge-member.entity.js';
import { Challenge } from '../challenges/challenge.entity.js';
import type { Requester } from '../challenges/challenges.service.js';
import { ChallengesService } from '../challenges/challenges.service.js';
import { MemberPeriod } from '../challenges/member-period.entity.js';
import { countRange, periodForWeek } from '../challenges/period.js';
import { apiError } from '../common/errors.js';
import { addDays, kstDate, kstWeekStart } from '../common/kst.js';
import {
  deadlineOf,
  estimateMinutes,
  mergedMinutes,
  msRange,
  progressOf,
  restAdjustedTarget,
  streakWeeks,
  type Rec,
} from '../review/aggregate.js';
import type { WeekDto } from '../weeks/weeks.dto.js';
import { proposeAdjustment } from '../challenges/adjust.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { inheritMonthlyGoal } from '../challenges/challenges.service.js';
import { WeeksService } from '../weeks/weeks.service.js';
import { Record as Rec0 } from './record.entity.js';
import type {
  CreateRecordDto,
  RecordDto,
  RecordItemDto,
  RecordListDto,
  RecordResultDto,
  RecordWarningDto,
  ReviewPromptDto,
  StartTimerDto,
  StartTimerResultDto,
  StopTimerDto,
  TimerDto,
  TodayChallengeDto,
  TodayDto,
  UpdateRecordDto,
} from './records.dto.js';

const BUNDLE_KO = { commute: '출퇴근', evening: '저녁', weekend: '주말', other: '지금' } as const;
const FUTURE_SLACK_MS = 2 * 60_000;

// 기록은 이번 주와 지난 주 것까지만 받는다(일요일 밤 것을 월요일에 적는 정도). 더 옛날은 기록 수정 화면이 아니라 거절 — 지난 기간 목표 행이 몰래 생기지 않게(리뷰 10-26).
function parseTime(raw: string): Date {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) throw apiError('VALIDATION', '시각 형식 오류');
  return d;
}

@Injectable()
export class RecordsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly weeks: WeeksService,
    private readonly challenges: ChallengesService,
    private readonly notifications: NotificationsService,
  ) {}

  // 3초 기록. 멱등(client_event_id). 겹치면 저장하고 OVERLAP. 1행 그대로(자정·주 넘어도) — 집계가 자른다.
  async create(me: Requester, dto: CreateRecordDto, now = new Date()): Promise<RecordResultDto> {
    const endedAt = dto.endedAt ? parseTime(dto.endedAt) : now;
    if (endedAt.getTime() > now.getTime() + FUTURE_SLACK_MS) throw apiError('FUTURE_TIME');
    const weekOfEnd = kstWeekStart(endedAt);
    const thisWeek = kstWeekStart(now);
    if (weekOfEnd !== thisWeek && weekOfEnd !== addDays(thisWeek, -7))
      throw apiError('VALIDATION', '지난 주까지만 기록할 수 있음');
    if (dto.startedAt !== undefined && dto.minutes !== undefined)
      throw apiError('VALIDATION', '시작 시각과 분은 하나만 보내요');

    const { ch, member } = await this.joined(this.db.manager, me.id, dto.challengeId);
    const qty = dto.qty ?? 1;
    if (ch.measure === 'time' && !ch.isHabit && qty !== 1)
      throw apiError('VALIDATION', '시간 챌린지는 개수 없음');

    // 이 기록이 속한 기간(끝난 시각 기준) — 목표 행이 없으면 만든다(get-or-create). 목표는 바로 앞 기간이 '이어하기'면 그 값, 아니면 0(목표 없음).
    const period = await this.ensurePeriod(this.db.manager, ch, member.id, weekOfEnd, now);

    // 길이: 시작 시각 > 분 > 추정(1회 최소 → 최근 3번 평균 → 30분). 횟수만·습관은 0분.
    let startedAt: Date;
    if (dto.startedAt !== undefined) startedAt = parseTime(dto.startedAt);
    else if (dto.minutes !== undefined) startedAt = new Date(endedAt.getTime() - dto.minutes * 60_000);
    else {
      const recent = await this.recentDurations(member.id, 3);
      startedAt = new Date(
        endedAt.getTime() - estimateMinutes(ch.measure, ch.isHabit, period.minSessionMinutes, recent) * 60_000,
      );
    }
    if (startedAt.getTime() > endedAt.getTime()) throw apiError('VALIDATION', '시작이 끝보다 뒤');
    if (endedAt.getTime() - startedAt.getTime() > 24 * 3_600_000) throw apiError('TIMER_TOO_LONG');

    const repo = this.db.getRepository(Rec0);
    const inserted = await repo
      .createQueryBuilder()
      .insert()
      .values({
        userId: me.id,
        memberId: member.id,
        clientEventId: dto.clientEventId,
        startedAt,
        endedAt,
        qty,
        source: dto.source ?? 'tap',
      })
      .orIgnore()
      .execute();
    const row = await repo.findOneByOrFail({ userId: me.id, clientEventId: dto.clientEventId });
    const duplicate = (inserted.raw as unknown[]).length === 0; // ON CONFLICT DO NOTHING 이면 RETURNING 이 비어 온다(identifiers 는 채워져서 못 씀)
    // 같은 ID 가 켜진 타이머 행이면(끝 시각 없음) 기록으로 돌려줄 수 없다 — 500 이면 sync 큐가 영영 막혀서 400 으로(리뷰 11-02)
    if (row.endedAt === null) throw apiError('VALIDATION', '켜진 타이머와 같은 ID');
    // 같은 ID 로 다른 챌린지를 보냈어도 저장된 행의 챌린지를 돌려준다
    const rowChallengeId =
      duplicate && row.memberId !== member.id
        ? (await this.db.getRepository(ChallengeMember).findOneByOrFail({ id: row.memberId })).challengeId
        : ch.id;

    return {
      record: toDto(row, rowChallengeId),
      warnings: await this.warningsOf(row, now),
      duplicate,
    };
  }

  // 그 주 기록 목록(그 주와 겹치는 기록 — 주를 넘는 기록은 두 주 다에, #26 11-02) + 겹침. 10번 시트 목록·16번 타임라인.
  async list(me: Requester, weekStart: string, challengeId?: string): Promise<RecordListDto> {
    const range = periodForWeek('week', weekStart);
    const rows = (await this.db.query(
      `SELECT r.id, r.member_id, r.started_at, r.ended_at, r.qty, r.source, r.rev, m.challenge_id, c.name AS challenge_name,
              COALESCE((SELECT array_agg(o.id ORDER BY o.started_at) FROM records o
                          WHERE o.user_id = r.user_id AND o.deleted_at IS NULL AND o.id <> r.id AND o.ended_at IS NOT NULL
                            AND tstzrange(o.started_at, o.ended_at, '[)') && tstzrange(r.started_at, r.ended_at, '[)')), '{}') AS overlap_ids
         FROM records r JOIN challenge_members m ON m.id = r.member_id JOIN challenges c ON c.id = m.challenge_id
        WHERE r.user_id = $1 AND r.deleted_at IS NULL AND r.ended_at IS NOT NULL
          AND r.ended_at >= $2::timestamptz AND r.started_at < $3::timestamptz -- 회고·확정 크론과 같은 조건(월 00:00 정각에 끝난 건 두 주 다 — 횟수는 이번 주로 셈)
          AND ($4::uuid IS NULL OR m.challenge_id = $4::uuid)
        ORDER BY r.ended_at DESC LIMIT 500`,
      [
        me.id,
        new Date(msRange(range.start, range.end).startMs),
        new Date(msRange(range.start, range.end).endMs),
        challengeId ?? null,
      ],
    )) as {
      id: string;
      started_at: Date;
      ended_at: Date;
      qty: number;
      source: Rec0['source'];
      rev: number;
      challenge_id: string;
      challenge_name: string;
      overlap_ids: string[];
    }[];
    const records: RecordItemDto[] = rows.map((r) => ({
      id: r.id,
      challengeId: r.challenge_id,
      challengeName: r.challenge_name,
      startedAt: r.started_at,
      endedAt: r.ended_at,
      qty: r.qty,
      source: r.source,
      rev: r.rev,
      minutes: Math.round((r.ended_at.getTime() - r.started_at.getTime()) / 60_000),
      overlapIds: r.overlap_ids,
    }));
    return { weekStart, records };
  }

  // 고치기: 시작·끝·qty·챌린지. baseRev 가 서버 rev 와 같을 때만 반영하고 rev+1(API 1장). 겹침은 OVERLAP. 확정된 주로 옮기거나 그 주 것을 고쳐도 확정 숫자는 그대로(LATE_FOR_FINALIZED).
  async update(me: Requester, id: string, dto: UpdateRecordDto, now = new Date()): Promise<RecordResultDto> {
    if (dto.startedAt !== undefined && dto.minutes !== undefined)
      throw apiError('VALIDATION', '시작 시각과 분은 하나만 보내요');
    const nothing =
      dto.challengeId === undefined &&
      dto.endedAt === undefined &&
      dto.startedAt === undefined &&
      dto.minutes === undefined &&
      dto.qty === undefined;
    const result = await this.db.transaction(async (em) => {
      const repo = em.getRepository(Rec0);
      const cur = await repo.findOne({
        where: { id, userId: me.id, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      if (!cur || cur.endedAt === null) throw apiError('NOT_FOUND');
      const curChallengeId = (await em.getRepository(ChallengeMember).findOneByOrFail({ id: cur.memberId }))
        .challengeId;
      if (cur.rev !== dto.baseRev) {
        const ch = await em.getRepository(Challenge).findOneByOrFail({ id: curChallengeId });
        return { conflict: true as const, row: cur, ch };
      }
      if (nothing) {
        // 바꿀 칸이 없으면 rev 를 올리지 않는다(다른 기기의 대기 중 수정이 괜히 충돌나지 않게)
        const ch0 = await em.getRepository(Challenge).findOneByOrFail({ id: curChallengeId });
        return { conflict: false as const, row: cur, ch: ch0 };
      }
      // 챌린지 바꾸기 → 그 참여로. 끝낸·남의 챌린지는 404
      const { ch, member } = await this.joined(
        em,
        me.id,
        dto.challengeId ?? curChallengeId,
        '그 챌린지를 찾을 수 없음',
      );

      const endedAt = dto.endedAt !== undefined ? parseTime(dto.endedAt) : cur.endedAt;
      if (endedAt.getTime() > now.getTime() + FUTURE_SLACK_MS) throw apiError('FUTURE_TIME');
      const weekOfEnd = kstWeekStart(endedAt);
      const thisWeek = kstWeekStart(now);
      if (weekOfEnd !== thisWeek && weekOfEnd !== addDays(thisWeek, -7)) {
        throw apiError(
          'VALIDATION',
          dto.endedAt !== undefined ? '지난 주까지만 기록할 수 있음' : '지난 주보다 옛날 기록은 고칠 수 없음',
        );
      }
      let startedAt = cur.startedAt;
      if (dto.startedAt !== undefined) startedAt = parseTime(dto.startedAt);
      else if (dto.minutes !== undefined) startedAt = new Date(endedAt.getTime() - dto.minutes * 60_000);
      else if (dto.endedAt !== undefined)
        startedAt = new Date(endedAt.getTime() - (cur.endedAt.getTime() - cur.startedAt.getTime())); // 끝만 옮기면 길이 유지
      if (startedAt.getTime() > endedAt.getTime()) throw apiError('VALIDATION', '시작이 끝보다 뒤');
      if (endedAt.getTime() - startedAt.getTime() > 24 * 3_600_000) throw apiError('TIMER_TOO_LONG');
      const qty = dto.qty ?? cur.qty;
      if (ch.measure === 'time' && !ch.isHabit && qty !== 1)
        throw apiError('VALIDATION', '시간 챌린지는 개수 없음');

      await this.ensurePeriod(em, ch, member.id, weekOfEnd, now);
      cur.memberId = member.id;
      cur.startedAt = startedAt;
      cur.endedAt = endedAt;
      cur.qty = qty;
      cur.source = 'edit';
      cur.rev = cur.rev + 1;
      cur.changedAt = now; // 마감 뒤 고친 것은 그 주 확정에서 빠짐(#124)
      await repo.save(cur);
      return { conflict: false as const, row: cur, ch };
    });
    if (result.conflict) {
      throw apiError('RECORD_CONFLICT', undefined, { record: toDto(result.row, result.ch.id) });
    }
    return {
      record: toDto(result.row, result.ch.id),
      warnings: await this.warningsOf(result.row, now),
      duplicate: false,
    };
  }

  // 타이머 시작(API 3-2). 시작 시각은 서버 지금. 멱등(client_event_id). 켜진 게 있으면 409 TIMER_RUNNING + 그 타이머 — 한 사람당 하나는 부분 UNIQUE(uq_records_running_timer)가 지킨다.
  // 켜져 있어도 +N분·방금 끝은 막지 않는다(겹침 경고만, 10-26 결정). 2·4시간 알림 예약은 ③ 알림에서.
  async startTimer(me: Requester, dto: StartTimerDto, now = new Date()): Promise<StartTimerResultDto> {
    const { ch, member } = await this.joined(this.db.manager, me.id, dto.challengeId);
    // 타이머는 시간을 재는 챌린지만(시간·횟수+최소). 폰은 버튼을 숨기지만 판단은 서버(11-02 리뷰)
    if (ch.measure === 'count' || ch.isHabit) throw apiError('VALIDATION', '타이머를 쓰지 않는 챌린지');
    await this.ensurePeriod(this.db.manager, ch, member.id, kstWeekStart(now), now);
    let inserted: unknown[];
    try {
      // 멱등 충돌만 조용히 넘긴다(대상 없는 ON CONFLICT 는 켜진 타이머 충돌까지 삼켜서 안 씀)
      inserted = (await this.db.query(
        `INSERT INTO records (user_id, member_id, client_event_id, started_at, ended_at, qty, source)
         VALUES ($1, $2, $3, $4, NULL, 1, 'timer') ON CONFLICT ON CONSTRAINT uq_records_user_id_client_event_id DO NOTHING RETURNING id`,
        [me.id, member.id, dto.clientEventId, now],
      )) as unknown[];
    } catch (e) {
      if (!isConstraint(e, 'uq_records_running_timer')) throw e;
      throw apiError('TIMER_RUNNING', undefined, { timer: await this.runningTimer(me.id) });
    }
    const row = await this.db.getRepository(Rec0).findOneByOrFail({ userId: me.id, clientEventId: dto.clientEventId });
    const running = row.endedAt === null && row.deletedAt === null;
    if (inserted.length && running) await this.notifications.scheduleTimer(me.id, row.id, row.startedAt); // 2·4시간 '타이머 n시간째'(#29)
    return { timer: running ? await this.runningTimer(me.id) : null, duplicate: inserted.length === 0 };
  }

  // 타이머 끝(API 3-2). 조건부 UPDATE(ended_at IS NULL) — 두 기기가 같이 꺼도 먼저 온 쪽만. 이미 꺼졌으면 200 + 그 행(duplicate=true).
  // endedAt 은 없으면 서버 지금, 24번 시트면 고친 시각. 24시간 넘으면 422 TIMER_TOO_LONG — 서버가 혼자 자르지 않는다(사용자가 정함).
  async stopTimer(me: Requester, dto: StopTimerDto, now = new Date()): Promise<RecordResultDto> {
    const repo = this.db.getRepository(Rec0);
    const cur = await repo.findOneBy({ id: dto.recordId, userId: me.id, deletedAt: IsNull() });
    if (!cur) throw apiError('NOT_FOUND');
    const member = await this.db.getRepository(ChallengeMember).findOneByOrFail({ id: cur.memberId });
    if (cur.endedAt !== null) return { record: toDto(cur, member.challengeId), warnings: [], duplicate: true };

    const endedAt = dto.endedAt ? parseTime(dto.endedAt) : now;
    if (endedAt.getTime() > now.getTime() + FUTURE_SLACK_MS) throw apiError('FUTURE_TIME');
    if (endedAt.getTime() < cur.startedAt.getTime()) throw apiError('VALIDATION', '끝이 시작보다 앞');
    if (endedAt.getTime() - cur.startedAt.getTime() > 24 * 3_600_000) throw apiError('TIMER_TOO_LONG');
    const weekOfEnd = kstWeekStart(endedAt);
    const thisWeek = kstWeekStart(now);
    if (weekOfEnd !== thisWeek && weekOfEnd !== addDays(thisWeek, -7))
      throw apiError('VALIDATION', '지난 주까지만 기록할 수 있음');
    // 끝낸 챌린지의 타이머도 끌 수는 있게(보관 여부 안 봄)
    const ch = await this.db.getRepository(Challenge).findOneByOrFail({ id: member.challengeId });
    await this.ensurePeriod(this.db.manager, ch, member.id, weekOfEnd, now);

    const res = await repo
      .createQueryBuilder()
      .update()
      .set({ endedAt, changedAt: now }) // 마감 뒤에 끈 타이머는 확정에서 빠짐(#124 — 켠 시각 기준이면 크론 시점에 따라 달라짐)
      .where('id = :id AND user_id = :u AND ended_at IS NULL AND deleted_at IS NULL', { id: cur.id, u: me.id })
      .execute();
    const row = await repo.findOneBy({ id: cur.id, deletedAt: IsNull() });
    if (!row || row.endedAt === null) throw apiError('NOT_FOUND'); // 그사이 다른 기기가 '안 했어요'(삭제)
    if (!res.affected) return { record: toDto(row, member.challengeId), warnings: [], duplicate: true }; // 그사이 다른 기기가 먼저 끔
    await this.notifications.cancelTimer(row.id); // 대기 중인 타이머 알림 취소(#29)
    return { record: toDto(row, member.challengeId), warnings: await this.warningsOf(row, now), duplicate: false };
  }

  // 켜진 타이머 하나(없으면 null). /today · 409 TIMER_RUNNING details 에 같이 쓴다.
  async runningTimer(userId: string): Promise<TimerDto | null> {
    const [r] = (await this.db.query(
      `SELECT r.id, r.member_id, r.started_at, c.id AS challenge_id, c.name, c.measure, c.is_habit,
              (SELECT p.min_session_minutes FROM member_periods p WHERE p.member_id = r.member_id ORDER BY p.period_start DESC LIMIT 1) AS min_session
         FROM records r JOIN challenge_members m ON m.id = r.member_id JOIN challenges c ON c.id = m.challenge_id
        WHERE r.user_id = $1 AND r.ended_at IS NULL AND r.deleted_at IS NULL`,
      [userId],
    )) as {
      id: string;
      member_id: string;
      started_at: Date;
      challenge_id: string;
      name: string;
      measure: Challenge['measure'];
      is_habit: boolean;
      min_session: number | null;
    }[];
    if (!r) return null;
    return {
      id: r.id,
      challengeId: r.challenge_id,
      challengeName: r.name,
      measure: r.measure,
      isHabit: r.is_habit,
      startedAt: r.started_at,
      estimateMinutes: estimateMinutes(
        r.measure,
        r.is_habit,
        r.min_session,
        await this.recentDurations(r.member_id, 3),
      ),
    };
  }

  // sync 의 update·delete 가 폰이 만든 ID(그 기록을 만든 create 의 clientEventId)로 대상을 가리킬 때(#25 리뷰 11-02 — 응답을 못 받아 서버 id 를 모르는 기록).
  // 지운 것까지 찾는다(delete 다시 보내기는 그대로 deleted, update 는 서비스가 NOT_FOUND)
  async idByClientEventId(userId: string, clientEventId: string): Promise<string | null> {
    const row = await this.db.getRepository(Rec0).findOne({ where: { userId, clientEventId }, select: { id: true } });
    return row?.id ?? null;
  }

  // 되돌리기·삭제. 내 것만, 두 번 눌러도 204.
  async remove(me: Requester, id: string): Promise<void> {
    const r = await this.db
      .getRepository(Rec0)
      .update({ id, userId: me.id, deletedAt: IsNull() }, { deletedAt: new Date() });
    if (r.affected) await this.notifications.cancelTimer(id); // 켜진 타이머를 '안 했어요'로 지우면 알림도(#29)
  }

  // 9번 홈 한 장. 요청 하나.
  async today(me: Requester, now = new Date()): Promise<TodayDto> {
    const date = kstDate(now);
    const weekStart = kstWeekStart(now);
    let week: WeekDto | null = null;
    try {
      week = await this.weeks.get(me.id, weekStart, me.mealsAsGap);
    } catch (e) {
      if (!(
        e instanceof Object &&
        'getResponse' in e &&
        (e as { getResponse(): { error?: { code?: string } } }).getResponse()?.error?.code === 'NO_TIMETABLE'
      ))
        throw e;
    }
    const plan = await this.challenges.week(me, weekStart, now);
    const members = await this.db.getRepository(ChallengeMember).findBy({ userId: me.id });
    const memberOf = new Map(members.map((m) => [m.challengeId, m.id]));
    const challengeOf = new Map(members.map((m) => [m.id, m.challengeId]));

    // 이번 주·이번 달에 걸칠 수 있는 기록을 한 번에(하루 여유 — 기록이 경계를 넘을 수 있어서)
    const weekRange = periodForWeek('week', weekStart);
    const monthRange = countRange('month', periodForWeek('month', weekStart)); // 세는 범위 = 목요일 규칙 주(#124)
    const from = [weekRange.start, monthRange.start].sort()[0];
    const to = [weekRange.end, monthRange.end].sort().at(-1) as string;
    // 기간 조건을 SQL 에 — 최근 N줄로 자르면 기록이 많은 달(습관·횟수)에 진행이 덜 나와서(#124)
    const span = msRange(addDays(from, -1), addDays(to, 1));
    const rows = await this.db
      .getRepository(Rec0)
      .createQueryBuilder('r')
      .where('r.user_id = :u AND r.deleted_at IS NULL AND r.ended_at >= :from AND r.started_at < :to', {
        u: me.id,
        from: new Date(span.startMs),
        to: new Date(span.endMs),
      })
      .orderBy('r.ended_at', 'DESC')
      .getMany();
    const recs = rows.filter(
      (r): r is Rec0 & { endedAt: Date } =>
        r.endedAt !== null && r.endedAt.getTime() >= span.startMs && r.startedAt.getTime() < span.endMs,
    );
    const byMember = new Map<string, Rec[]>();
    for (const r of recs) {
      const list = byMember.get(r.memberId) ?? [];
      list.push(r);
      byMember.set(r.memberId, list);
    }

    const wk = msRange(weekRange.start, weekRange.end);
    const mo = msRange(monthRange.start, monthRange.end);
    const facts = await this.weeks.streakFacts(me.id);
    const cards: TodayChallengeDto[] = plan.challenges.map((c) => {
      const mid = memberOf.get(c.id) ?? '';
      const mine = byMember.get(mid) ?? [];
      const range = c.period === 'week' ? wk : mo;
      const progress = progressOf(c.measure, c.isHabit, c.myPeriod?.minSessionMinutes ?? null, mine, range);
      const recent = mine
        .slice()
        .sort((a, b) => b.endedAt.getTime() - a.endedAt.getTime())
        .slice(0, 3)
        .map((r) => Math.round((r.endedAt.getTime() - r.startedAt.getTime()) / 60_000));
      return {
        id: c.id,
        name: c.name,
        measure: c.measure,
        period: c.period,
        isHabit: c.isHabit,
        whenHint: c.whenHint,
        groupName: c.groupName,
        // 달 챌린지는 쉰 주만큼 줄인 목표(#34, 회고·확정과 같은 규칙)
        target:
          c.myPeriod == null
            ? null
            : c.period === 'month'
              ? restAdjustedTarget(c.myPeriod.target, monthRange.start, monthRange.end, facts.rest)
              : c.myPeriod.target,
        minSessionMinutes: c.myPeriod?.minSessionMinutes ?? null,
        progress,
        estimateMinutes: estimateMinutes(c.measure, c.isHabit, c.myPeriod?.minSessionMinutes ?? null, recent),
        lastRecordedAt: mine[0]?.endedAt ?? null,
      };
    });
    // 남은 비율 큰 순(목표 없는 건 뒤) — 위 3개가 '오늘 할 만한 것'
    cards.sort((a, b) => remainRatio(b) - remainRatio(a));

    const weekRecs = recs.filter(
      (r) => r.endedAt.getTime() >= wk.startMs - 86_400_000 && r.startedAt.getTime() < wk.endMs,
    );
    const used = mergedMinutes(weekRecs, wk);
    const last = rows.find((r) => r.endedAt !== null);
    const weeksWith = (await this.db.query(
      `SELECT DISTINCT to_char(date_trunc('week', ended_at AT TIME ZONE 'Asia/Seoul'), 'YYYY-MM-DD') AS w
         FROM records WHERE user_id = $1 AND deleted_at IS NULL AND ended_at IS NOT NULL AND ended_at >= $2::timestamptz`,
      [me.id, new Date(now.getTime() - 400 * 86_400_000)],
    )) as { w: string }[];

    const todayIdx = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; // 0=월
    // 이번 주 틈 조각마다 채운 분(#168 한 주 지도) — 오늘 조각과 같은 규칙(구간 경계로 잘라 겹침 한 번)
    const weekPieces = week
      ? week.gap.pieces.map((p) => {
          const day = Date.parse(`${addDays(weekStart, p.weekday)}T00:00:00+09:00`);
          return {
            weekday: p.weekday,
            startMin: p.startMin,
            endMin: p.endMin,
            filledMinutes: mergedMinutes(recs, { startMs: day + p.startMin * 60_000, endMs: day + p.endMin * 60_000 }),
          };
        })
      : [];
    return {
      date,
      weekStart,
      isRest: week?.isRest ?? false,
      todayGapMinutes: week ? week.gap.days[todayIdx] : null,
      // 오늘 비는 구간 + 이미 채운 분(#96). 구간 경계로 잘라 겹침은 한 번만(review/aggregate.ts)
      todayPieces: week
        ? week.gap.pieces
            .filter((p) => p.weekday === todayIdx)
            .map((p) => {
              const day = Date.parse(`${date}T00:00:00+09:00`);
              const range = { startMs: day + p.startMin * 60_000, endMs: day + p.endMin * 60_000 };
              return {
                startMin: p.startMin,
                endMin: p.endMin,
                bundle: p.bundle,
                filledMinutes: mergedMinutes(recs, range),
              };
            })
        : [],
      weekGapMinutes: week ? week.gap.gapMinutes : null,
      // 요일별 채운 틈(#149) — 오늘 조각과 같은 규칙(그날 틈 구간마다 겹침 한 번)
      weekFilledMinutes: week
        ? [0, 1, 2, 3, 4, 5, 6].map((d) =>
            weekPieces.filter((p) => p.weekday === d).reduce((s, p) => s + p.filledMinutes, 0),
          )
        : null,
      weekPieces,
      weekRemainingMinutes: week ? Math.max(0, week.gap.gapMinutes - used) : null,
      streakWeeks: streakWeeks(weekStart, new Set(weeksWith.map((x) => x.w)), facts.rest, facts.stored),
      reviewPrompt: await this.reviewPromptOf(me.id, weekStart, now),
      lastChallengeId: last ? (challengeOf.get(last.memberId) ?? null) : null,
      suggestion: week ? suggestionOf(week, now, plan.challenges) : null,
      empty: !week ? 'no_timetable' : cards.length === 0 ? 'no_challenges' : null,
      challenges: cards,
      timer: await this.runningTimer(me.id),
      adjustment: week ? adjustmentOf(week, plan.challenges, cards, todayIdx, now) : null,
    };
  }

  // 그 기록이 속한 기간의 목표 행이 없으면 만든다. 목표는 반복 챌린지면 바로 앞 기간 값, 아니면 0.
  // 회고의 '여기까지'(stop)는 못 채운 양을 안 넘긴다는 뜻이지 챌린지를 끝내는 게 아니다 — 끝내기는 archive(리뷰 10-26).
  // 마감이 지난 기간에 늦게 적으면 목표 0으로 — 확정 때 0% 로 남지 않고 '기록만' 남게(리뷰 10-26).
  // 기록을 붙일 수 있는 챌린지 = 내가 참여 중(나가지 않은)이고 끝나지 않은 것. 만든 사람 기준이 아님 — 그룹 챌린지는 남이 만들어도 내 기록(#38).
  // 남의·끝낸·나간 챌린지는 있는지도 알리지 않게 404.
  private async joined(
    em: EntityManager,
    userId: string,
    challengeId: string,
    message?: string,
  ): Promise<{ ch: Challenge; member: ChallengeMember }> {
    const member = await em
      .getRepository(ChallengeMember)
      .createQueryBuilder('m')
      .innerJoinAndSelect('m.challenge', 'c')
      .where('m.challenge_id = :challengeId AND m.user_id = :userId AND m.left_at IS NULL AND c.archived_at IS NULL', {
        challengeId,
        userId,
      })
      .getOne();
    if (!member?.challenge) throw apiError('NOT_FOUND', message);
    return { ch: member.challenge, member };
  }

  private async ensurePeriod(
    em: EntityManager,
    ch: Challenge,
    memberId: string,
    weekOfEnd: string,
    now: Date,
  ): Promise<MemberPeriod> {
    const range = periodForWeek(ch.period, weekOfEnd);
    const periodRepo = em.getRepository(MemberPeriod);
    const found = await periodRepo.findOneBy({ memberId, periodStart: range.start });
    if (found) return found;
    const last = await periodRepo
      .createQueryBuilder('p')
      .where('p.member_id = :m AND p.period_start < :s', { m: memberId, s: range.start })
      .orderBy('p.period_start', 'DESC')
      .getOne();
    const closed = deadlineOf(countRange(ch.period, range).end).getTime() <= now.getTime();
    const carry = last && ch.repeats && !closed ? last : null;
    await periodRepo
      .createQueryBuilder()
      .insert()
      .values({
        memberId,
        periodStart: range.start,
        periodEnd: range.end,
        target: carry?.target ?? 0,
        minSessionMinutes:
          carry?.minSessionMinutes ?? (ch.measure === 'count_min' ? (last?.minSessionMinutes ?? 30) : null),
      })
      .orIgnore()
      .execute();
    await inheritMonthlyGoal(em, memberId, ch.period, range.start); // 같은 달 월 목표 연결 이어받기(#37)
    return periodRepo.findOneByOrFail({ memberId, periodStart: range.start });
  }

  // 회고 진입 카드(15번): 일요일 18시 뒤엔 이번 주, 아니면 회고 안 한 지난주(그 주에 주 챌린지가 있었을 때만). 회고는 이번 주·지난 주만 끝낼 수 있어서 그보다 옛날은 안 띄운다.
  private async reviewPromptOf(userId: string, weekStart: string, now: Date): Promise<ReviewPromptDto | null> {
    const last = addDays(weekStart, -7);
    const reviewed = await this.weeks.reviewedAt(userId, [weekStart, last]);
    const kst = new Date(now.getTime() + 9 * 3_600_000);
    if (
      kst.getUTCDay() === 0 &&
      kst.getUTCHours() >= 18 &&
      reviewed.has(weekStart) &&
      !reviewed.get(weekStart) &&
      (await this.challenges.hadWeek(userId, weekStart))
    ) {
      return { week: weekStart, kind: 'this' };
    }
    // 지난주 회고 카드는 월요일 하루만(11-09 #141 — 한 주 내내 홈에 남지 않게). 그 뒤 회고는 챌린지 탭 '지난주 돌아보기'
    if (kst.getUTCDay() === 1 && reviewed.has(last) && !reviewed.get(last) && (await this.challenges.hadWeek(userId, last)))
      return { week: last, kind: 'last' };
    return null;
  }

  // 겹침(OVERLAP) + 마감이 지난 주·기간의 기록(LATE_FOR_FINALIZED — 저장은 되고 확정 숫자엔 안 들어감).
  // 확정 여부(finalized_at)가 아니라 마감 시각으로 본다 — 크론이 늦거나 실패해도 '안 셈'과 경고가 어긋나지 않게(리뷰 10-26).
  private async warningsOf(row: Rec0, now: Date): Promise<RecordWarningDto[]> {
    const warnings: RecordWarningDto[] = [];
    const overlaps = await this.overlapsOf(row.userId, row);
    if (overlaps.length) warnings.push({ code: 'OVERLAP', recordIds: overlaps });
    const date = kstDate(row.endedAt as Date);
    const [period] = (await this.db.query(
      `SELECT period_end::text AS "end" FROM member_periods WHERE member_id = $1 AND period_start <= $2::date AND period_end >= $2::date LIMIT 1`,
      [row.memberId, date],
    )) as { end: string }[];
    const weekDeadline = deadlineOf(addDays(kstWeekStart(row.endedAt as Date), 6));
    const late = now.getTime() > weekDeadline.getTime() || (period && now.getTime() > deadlineOf(period.end).getTime());
    if (late) warnings.push({ code: 'LATE_FOR_FINALIZED', recordIds: [] });
    return warnings;
  }

  private async overlapsOf(userId: string, row: Rec0): Promise<string[]> {
    const rows = (await this.db.query(
      `SELECT id FROM records WHERE user_id = $1 AND deleted_at IS NULL AND id <> $2 AND ended_at IS NOT NULL
         AND tstzrange(started_at, ended_at, '[)') && tstzrange($3::timestamptz, $4::timestamptz, '[)') ORDER BY started_at LIMIT 20`,
      [userId, row.id, row.startedAt, row.endedAt],
    )) as { id: string }[];
    return rows.map((o) => o.id);
  }

  private async recentDurations(memberId: string, n: number): Promise<number[]> {
    const rows = await this.db.getRepository(Rec0).find({
      where: { memberId, deletedAt: IsNull() },
      order: { endedAt: 'DESC' },
      take: n + 2,
    });
    return rows
      .filter((r) => r.endedAt)
      .slice(0, n)
      .map((r) => Math.round(((r.endedAt as Date).getTime() - r.startedAt.getTime()) / 60_000));
  }
  // 탈퇴(#90 A안, 11-03) — admin AccountService 가 한 트랜잭션(em)에서 부른다. 정책: 확정 숫자(user_weeks·member_periods)만 남기고 개인 내용은 지운다.
  // 지운 기록 30일 정리(인프라 7장, #124) — deleted_at 이 30일 지난 행을 실제로 지운다. 1000줄씩 최대 rounds 번.
  // 30일이면 그 주는 이미 확정이라 숫자는 안 바뀐다. 대기 타이머 알림은 FK CASCADE 로 같이 지워짐.
  // 같은 clientEventId 가 30일 뒤 다시 와도 '지난 주보다 옛날'이라 400 — 지운 기록이 되살아나지 않는다.
  async cleanupDeleted(now = new Date(), rounds = 20): Promise<number> {
    const before = new Date(now.getTime() - 30 * 86_400_000);
    let total = 0;
    for (let i = 0; i < rounds; i++) {
      const [, n] = (await this.db.query(
        `DELETE FROM records WHERE id IN (SELECT id FROM records WHERE deleted_at < $1 ORDER BY deleted_at LIMIT 1000)`,
        [before],
      )) as [unknown, number];
      total += n;
      if (n < 1000) break;
    }
    return total;
  }

  async purgeForWithdraw(em: EntityManager, userId: string): Promise<void> {
    await em.query(`DELETE FROM records WHERE user_id = $1`, [userId]); // 켜진 타이머 포함. 확정 숫자는 user_weeks·member_periods 에 이미 있음
    await em.query(`DELETE FROM plans WHERE user_id = $1`, [userId]); // 틈 계획(#207)
  }
}

function isConstraint(e: unknown, name: string): boolean {
  return (
    e instanceof QueryFailedError &&
    (e as QueryFailedError & { driverError?: { constraint?: string } }).driverError?.constraint === name
  );
}

// 목표 조정 제안(#33) — 이번 주 주 챌린지만. 쉬는 주·'그대로'·확정된 주는 안 묻는다. 계산은 challenges/adjust.ts.
function adjustmentOf(
  week: WeekDto,
  plan: {
    id: string;
    groupId: string | null;
    myPeriod: { gapAtAdjust: number | null; finalizedAt: Date | null } | null;
  }[],
  cards: TodayChallengeDto[],
  todayIdx: number,
  now: Date,
) {
  if (week.isRest || week.adjustDismissed || week.finalizedAt) return null;
  const meta = new Map(plan.map((c) => [c.id, c]));
  const weekly = cards.filter(
    (c) => c.period === 'week' && c.target !== null && !meta.get(c.id)?.myPeriod?.finalizedAt,
  );
  const adjusted = weekly.map((c) => meta.get(c.id)?.myPeriod?.gapAtAdjust).filter((g): g is number => g != null);
  // 남은 틈 = 내일부터 일요일까지 요일별 틈 + 오늘 구간 중 지금 뒤
  const kst = new Date(now.getTime() + 9 * 3_600_000);
  const nowMin = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  const todayLeft = week.gap.pieces
    .filter((p) => p.weekday === todayIdx)
    .reduce((a, p) => a + Math.max(0, p.endMin - Math.max(p.startMin, nowMin)), 0);
  const future = week.gap.days.slice(todayIdx + 1).reduce((a, b) => a + b, 0) + todayLeft;
  return proposeAdjustment(
    weekly.map((c) => ({
      challengeId: c.id,
      name: c.name,
      measure: c.measure,
      isHabit: c.isHabit,
      isGroup: meta.get(c.id)?.groupId != null,
      target: c.target as number,
      minSessionMinutes: c.minSessionMinutes,
      progress: c.progress,
    })),
    {
      gapMinutes: week.gap.gapMinutes,
      plainGapMinutes: week.plainGapMinutes,
      lastGapAtAdjust: adjusted.length ? Math.min(...adjusted) : null,
      futureGapMinutes: future,
      weekday: todayIdx,
      busyLabels: week.exceptions.filter((x) => !x.removes).map((x) => x.label),
    },
  );
}

function remainRatio(c: TodayChallengeDto): number {
  if (c.target === null || c.target === 0) return -1;
  return Math.max(0, 1 - c.progress / c.target);
}

// "지금 출퇴근 틈 · 독서 어때요?" — 지금이 든 틈 조각의 묶음에 when_hint 로 걸린 챌린지가 있을 때만.
function suggestionOf(week: WeekDto, now: Date, cards: { name: string; whenHint: string | null }[]): string | null {
  const kst = new Date(now.getTime() + 9 * 3_600_000);
  const weekday = (kst.getUTCDay() + 6) % 7;
  const min = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  const piece = week.gap.pieces.find((p) => p.weekday === weekday && p.startMin <= min && min < p.endMin);
  if (!piece) return null;
  const hit = cards.find((c) => c.whenHint === piece.bundle);
  if (!hit) return null;
  return `지금 ${BUNDLE_KO[piece.bundle]} 틈 · ${hit.name} 어때요?`;
}

function toDto(r: Rec0, challengeId: string): RecordDto {
  const endedAt = r.endedAt as Date;
  return {
    id: r.id,
    challengeId,
    startedAt: r.startedAt,
    endedAt,
    qty: r.qty,
    source: r.source,
    minutes: Math.round((endedAt.getTime() - r.startedAt.getTime()) / 60_000),
    rev: r.rev,
  };
}
