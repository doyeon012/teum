import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Requester } from '../challenges/challenges.service.js';
import { apiError } from '../common/errors.js';
import { addDays, kstWeekStart } from '../common/kst.js';
import { GroupsService } from '../groups/groups.service.js';
import { currentMonth, monthRange } from '../monthly-goals/month.js';
import { mergedMinutes, msRange, type Rec, weeksOfMonth } from '../review/aggregate.js';
import { type Entry, rankEntries } from './rank.js';
import type { RankingDto, RankingQueryDto } from './rankings.dto.js';

// 개인 순위(#124, 화면 30). 집계 모듈(코드설계 2-1) — user_weeks·records·users·group_members 를 읽기 전용 SQL 로. 쓰기 없음.
// 틈 = 주 행 gap_minutes(주 행이 없으면 그 주는 빠짐), 채운 시간 = 확정이면 filled_minutes, 전이면 기록 겹침 합침(틈까지). 계산은 rank.ts.
@Injectable()
export class RankingsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly groups: GroupsService,
  ) {}

  async get(me: Requester, q: RankingQueryDto, now = new Date()): Promise<RankingDto> {
    const scope = q.scope ?? 'friends';
    const period = q.period ?? 'week';
    const mine = await this.groups.myGroupIds(me.id);
    let groupIds = mine;
    if (scope === 'group') {
      if (!q.groupId) throw apiError('VALIDATION', '그룹 순위는 groupId 가 필요해요');
      if (!mine.includes(q.groupId)) throw apiError('NOT_FOUND');
      groupIds = [q.groupId];
    }
    const people = (await this.db.query(
      `SELECT u.id, u.nickname, u.hide_from_ranking FROM users u
        WHERE u.deleted_at IS NULL AND (u.id = $1 OR u.id IN (
          SELECT gm.user_id FROM group_members gm WHERE gm.group_id = ANY($2::uuid[]) AND gm.left_at IS NULL))`,
      [me.id, groupIds],
    )) as { id: string; nickname: string; hide_from_ranking: boolean }[];

    const weekStart = kstWeekStart(now);
    const month = currentMonth(now);
    const weeks =
      period === 'week'
        ? [weekStart]
        : weeksOfMonth(monthRange(month).start, monthRange(month).end).filter((w) => w <= weekStart);
    const ids = people.map((p) => p.id);
    const rows = (await this.db.query(
      `SELECT user_id, week_start::text AS w, gap_minutes, is_rest, filled_minutes, finalized_at FROM user_weeks
        WHERE user_id = ANY($1::uuid[]) AND week_start = ANY($2::date[])`,
      [ids, weeks],
    )) as {
      user_id: string;
      w: string;
      gap_minutes: number | null;
      is_rest: boolean;
      filled_minutes: number | null;
      finalized_at: Date | null;
    }[];

    // 확정 전 주의 기록만 읽음(겹침 합침은 사람·주 단위)
    const open = rows.filter((r) => !r.finalized_at && !r.is_rest);
    const span = msRange(weeks[0] ?? weekStart, addDays(weeks.at(-1) ?? weekStart, 6));
    const recs = open.length
      ? ((await this.db.query(
          `SELECT user_id, started_at AS "startedAt", ended_at AS "endedAt", qty FROM records
            WHERE user_id = ANY($1::uuid[]) AND deleted_at IS NULL AND ended_at IS NOT NULL AND ended_at >= $2 AND started_at < $3`,
          [[...new Set(open.map((r) => r.user_id))], new Date(span.startMs), new Date(span.endMs)],
        )) as (Rec & { user_id: string })[])
      : [];

    const entries: Entry[] = people.map((p) => {
      const mineRows = rows.filter((r) => r.user_id === p.id);
      let gap = 0;
      let filled = 0;
      for (const r of mineRows) {
        if (r.is_rest || !r.gap_minutes) continue;
        gap += r.gap_minutes;
        const f = r.finalized_at
          ? (r.filled_minutes ?? 0)
          : mergedMinutes(
              recs.filter((x) => x.user_id === p.id),
              msRange(r.w, addDays(r.w, 6)),
            );
        filled += Math.min(f, r.gap_minutes);
      }
      const resting = mineRows.length > 0 && mineRows.every((r) => r.is_rest);
      return {
        userId: p.id,
        nickname: p.nickname,
        filled,
        gap,
        resting,
        hidden: p.hide_from_ranking,
        isMe: p.id === me.id,
      };
    });
    const ranked = rankEntries(entries);
    const meEntry = entries.find((e) => e.isMe);
    return {
      scope,
      period,
      weekStart,
      month,
      finalized: rows.length > 0 && rows.every((r) => !!r.finalized_at),
      me: {
        rank: ranked.me.rank,
        rate: ranked.me.rate,
        filledMinutes: meEntry?.filled ?? 0,
        gapMinutes: meEntry?.gap ?? 0,
        resting: meEntry?.resting ?? false,
        hidden: meEntry?.hidden ?? false,
      },
      items: ranked.items,
      total: entries.filter((e) => !e.hidden && !e.resting && e.gap > 0).length,
    };
  }
}
