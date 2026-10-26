import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull } from 'typeorm';
import { ChallengeMember } from '../challenges/challenge-member.entity.js';
import { Challenge } from '../challenges/challenge.entity.js';
import type { Requester } from '../challenges/challenges.service.js';
import { ChallengesService } from '../challenges/challenges.service.js';
import { MemberPeriod } from '../challenges/member-period.entity.js';
import { periodForWeek } from '../challenges/period.js';
import { apiError } from '../common/errors.js';
import { addDays, kstDate, kstWeekStart } from '../common/kst.js';

// 기록은 이번 주와 지난 주 것까지만 받는다(일요일 밤 것을 월요일에 적는 정도). 더 옛날은 기록 수정 화면이 아니라 거절 — 지난 기간 목표 행이 몰래 생기지 않게(리뷰 10-26).
function parseTime(raw: string): Date {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) throw apiError('VALIDATION', '시각 형식이 이상해요');
  return d;
}
import { estimateMinutes, mergedMinutes, msRange, progressOf, streakWeeks, type Rec } from '../review/aggregate.js';
import type { WeekDto } from '../weeks/weeks.dto.js';
import { WeeksService } from '../weeks/weeks.service.js';
import { Record as Rec0 } from './record.entity.js';
import type { CreateRecordDto, RecordDto, RecordResultDto, TodayChallengeDto, TodayDto } from './records.dto.js';

const BUNDLE_KO = { commute: '출퇴근', evening: '저녁', weekend: '주말', other: '지금' } as const;
const FUTURE_SLACK_MS = 2 * 60_000;

@Injectable()
export class RecordsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly weeks: WeeksService,
    private readonly challenges: ChallengesService,
  ) {}

  // 3초 기록. 멱등(client_event_id). 겹치면 저장하고 OVERLAP. 1행 그대로(자정·주 넘어도) — 집계가 자른다.
  async create(me: Requester, dto: CreateRecordDto, now = new Date()): Promise<RecordResultDto> {
    const endedAt = dto.endedAt ? parseTime(dto.endedAt) : now;
    if (endedAt.getTime() > now.getTime() + FUTURE_SLACK_MS) throw apiError('FUTURE_TIME');
    const weekOfEnd = kstWeekStart(endedAt);
    const thisWeek = kstWeekStart(now);
    if (weekOfEnd !== thisWeek && weekOfEnd !== addDays(thisWeek, -7)) throw apiError('VALIDATION', '지난 주까지만 기록할 수 있어요');
    if (dto.startedAt !== undefined && dto.minutes !== undefined) throw apiError('VALIDATION', '시작 시각과 분은 하나만 보내요');

    const ch = await this.db.getRepository(Challenge).findOneBy({ id: dto.challengeId, ownerId: me.id, archivedAt: IsNull() });
    if (!ch) throw apiError('NOT_FOUND');
    const member = await this.db.getRepository(ChallengeMember).findOneByOrFail({ challengeId: ch.id, userId: me.id });
    const qty = dto.qty ?? 1;
    if (ch.measure === 'time' && !ch.isHabit && qty !== 1) throw apiError('VALIDATION', '시간 챌린지는 개수를 세지 않아요');

    // 이 기록이 속한 기간(끝난 시각 기준) — 목표 행이 없으면 만든다(get-or-create). 목표는 바로 앞 기간이 '이어하기'면 그 값, 아니면 0(목표 없음).
    const range = periodForWeek(ch.period, weekOfEnd);
    const periodRepo = this.db.getRepository(MemberPeriod);
    let period = await periodRepo.findOneBy({ memberId: member.id, periodStart: range.start });
    if (!period) {
      const last = await periodRepo
        .createQueryBuilder('p')
        .where('p.member_id = :m AND p.period_start < :s', { m: member.id, s: range.start })
        .orderBy('p.period_start', 'DESC')
        .getOne();
      const carry = last && last.outcome !== 'stop' && ch.repeats ? last : null; // '끝'이라 했거나 반복 아님이면 목표 없이
      await periodRepo
        .createQueryBuilder()
        .insert()
        .values({ memberId: member.id, periodStart: range.start, periodEnd: range.end, target: carry?.target ?? 0, minSessionMinutes: carry?.minSessionMinutes ?? (ch.measure === 'count_min' ? (last?.minSessionMinutes ?? 30) : null) })
        .orIgnore()
        .execute();
      period = await periodRepo.findOneByOrFail({ memberId: member.id, periodStart: range.start });
    }

    // 길이: 시작 시각 > 분 > 추정(1회 최소 → 최근 3번 평균 → 30분). 횟수만·습관은 0분.
    let startedAt: Date;
    if (dto.startedAt !== undefined) startedAt = parseTime(dto.startedAt);
    else if (dto.minutes !== undefined) startedAt = new Date(endedAt.getTime() - dto.minutes * 60_000);
    else {
      const recent = await this.recentDurations(member.id, 3);
      startedAt = new Date(endedAt.getTime() - estimateMinutes(ch.measure, ch.isHabit, period.minSessionMinutes, recent) * 60_000);
    }
    if (startedAt.getTime() > endedAt.getTime()) throw apiError('VALIDATION', '시작이 끝보다 뒤예요');
    if (endedAt.getTime() - startedAt.getTime() > 24 * 3_600_000) throw apiError('TIMER_TOO_LONG');

    const repo = this.db.getRepository(Rec0);
    const inserted = await repo
      .createQueryBuilder()
      .insert()
      .values({ userId: me.id, memberId: member.id, clientEventId: dto.clientEventId, startedAt, endedAt, qty, source: dto.source ?? 'tap' })
      .orIgnore()
      .execute();
    const row = await repo.findOneByOrFail({ userId: me.id, clientEventId: dto.clientEventId });
    const duplicate = (inserted.raw as unknown[]).length === 0; // ON CONFLICT DO NOTHING 이면 RETURNING 이 비어 온다(identifiers 는 채워져서 못 씀)
    // 같은 ID 로 다른 챌린지를 보냈어도 저장된 행의 챌린지를 돌려준다
    const rowChallengeId = duplicate && row.memberId !== member.id ? (await this.db.getRepository(ChallengeMember).findOneByOrFail({ id: row.memberId })).challengeId : ch.id;

    const overlaps = (await this.db.query(
      `SELECT id FROM records WHERE user_id = $1 AND deleted_at IS NULL AND id <> $2 AND ended_at IS NOT NULL
         AND tstzrange(started_at, ended_at, '[)') && tstzrange($3::timestamptz, $4::timestamptz, '[)') ORDER BY started_at LIMIT 20`,
      [me.id, row.id, row.startedAt, row.endedAt],
    )) as { id: string }[];
    return {
      record: toDto(row, rowChallengeId),
      warnings: overlaps.length ? [{ code: 'OVERLAP', recordIds: overlaps.map((o) => o.id) }] : [],
      duplicate,
    };
  }

  // 되돌리기·삭제. 내 것만, 두 번 눌러도 204.
  async remove(me: Requester, id: string): Promise<void> {
    await this.db.getRepository(Rec0).update({ id, userId: me.id, deletedAt: IsNull() }, { deletedAt: new Date() });
  }

  // 9번 홈 한 장. 요청 하나.
  async today(me: Requester, now = new Date()): Promise<TodayDto> {
    const date = kstDate(now);
    const weekStart = kstWeekStart(now);
    let week: WeekDto | null = null;
    try {
      week = await this.weeks.get(me.id, weekStart, me.mealsAsGap);
    } catch (e) {
      if (!(e instanceof Object && 'getResponse' in e && (e as { getResponse(): { error?: { code?: string } } }).getResponse()?.error?.code === 'NO_TIMETABLE')) throw e;
    }
    const plan = await this.challenges.week(me, weekStart, now);
    const members = await this.db.getRepository(ChallengeMember).findBy({ userId: me.id });
    const memberOf = new Map(members.map((m) => [m.challengeId, m.id]));
    const challengeOf = new Map(members.map((m) => [m.id, m.challengeId]));

    // 이번 주·이번 달에 걸칠 수 있는 기록을 한 번에(하루 여유 — 기록이 경계를 넘을 수 있어서)
    const weekRange = periodForWeek('week', weekStart);
    const monthRange = periodForWeek('month', weekStart);
    const from = [weekRange.start, monthRange.start].sort()[0];
    const to = [weekRange.end, monthRange.end].sort().at(-1) as string;
    const rows = await this.db.getRepository(Rec0).find({
      where: { userId: me.id, deletedAt: IsNull() },
      order: { endedAt: 'DESC' },
      take: 500,
    });
    const span = msRange(addDays(from, -1), addDays(to, 1));
    const recs = rows.filter((r): r is Rec0 & { endedAt: Date } => r.endedAt !== null && r.endedAt.getTime() >= span.startMs && r.startedAt.getTime() < span.endMs);
    const byMember = new Map<string, Rec[]>();
    for (const r of recs) {
      const list = byMember.get(r.memberId) ?? [];
      list.push(r);
      byMember.set(r.memberId, list);
    }

    const wk = msRange(weekRange.start, weekRange.end);
    const mo = msRange(monthRange.start, monthRange.end);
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
        target: c.myPeriod?.target ?? null,
        minSessionMinutes: c.myPeriod?.minSessionMinutes ?? null,
        progress,
        estimateMinutes: estimateMinutes(c.measure, c.isHabit, c.myPeriod?.minSessionMinutes ?? null, recent),
        lastRecordedAt: mine[0]?.endedAt ?? null,
      };
    });
    // 남은 비율 큰 순(목표 없는 건 뒤) — 위 3개가 '오늘 할 만한 것'
    cards.sort((a, b) => remainRatio(b) - remainRatio(a));

    const weekRecs = recs.filter((r) => r.endedAt.getTime() >= wk.startMs - 86_400_000 && r.startedAt.getTime() < wk.endMs);
    const used = mergedMinutes(weekRecs, wk);
    const last = rows.find((r) => r.endedAt !== null);
    const weeksWith = (await this.db.query(
      `SELECT DISTINCT to_char(date_trunc('week', ended_at AT TIME ZONE 'Asia/Seoul'), 'YYYY-MM-DD') AS w
         FROM records WHERE user_id = $1 AND deleted_at IS NULL AND ended_at IS NOT NULL AND ended_at >= $2::timestamptz`,
      [me.id, new Date(now.getTime() - 400 * 86_400_000)],
    )) as { w: string }[];

    const todayIdx = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; // 0=월
    return {
      date,
      weekStart,
      todayGapMinutes: week ? week.gap.days[todayIdx] : null,
      weekGapMinutes: week ? week.gap.gapMinutes : null,
      weekRemainingMinutes: week ? Math.max(0, week.gap.gapMinutes - used) : null,
      streakWeeks: streakWeeks(weekStart, new Set(weeksWith.map((x) => x.w))),
      lastChallengeId: last ? (challengeOf.get(last.memberId) ?? null) : null,
      suggestion: week ? suggestionOf(week, now, plan.challenges) : null,
      empty: !week ? 'no_timetable' : cards.length === 0 ? 'no_challenges' : null,
      challenges: cards,
    };
  }

  private async recentDurations(memberId: string, n: number): Promise<number[]> {
    const rows = await this.db.getRepository(Rec0).find({
      where: { memberId, deletedAt: IsNull() },
      order: { endedAt: 'DESC' },
      take: n + 2,
    });
    return rows.filter((r) => r.endedAt).slice(0, n).map((r) => Math.round(((r.endedAt as Date).getTime() - r.startedAt.getTime()) / 60_000));
  }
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
  };
}
