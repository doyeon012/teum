import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { addDays, kstWeekStart } from '../common/kst.js';
import { mergedMinutes, msRange } from '../review/aggregate.js';
import { WeeksService } from '../weeks/weeks.service.js';
import { apiError } from '../common/errors.js';
import { DEFAULTS, KINDS, type Kind } from './kinds.js';
import { PushService } from './push.js';
import { expiresAt, nextSendAt, timerNags } from './schedule.js';

const BATCH = 100;
const STUCK_MS = 15 * 60_000; // 'sending' 으로 15분 넘게 그대로면 서버가 보내다 죽은 것
const MAX_ATTEMPTS = 3;
const KEEP_DAYS = 30; // 보낸·취소·실패 알림 보존
const TAKEOVER_IDLE_MS = 30 * 86_400_000; // 남의 구독을 옮겨도 되는 '안 온 기간' = 토큰 수명(API 1-1)

export type DispatchResult = {
  filled: number;
  sent: number;
  failed: number;
  canceled: number;
  expired: number;
  recovered: number;
};
type Claimed = { id: string; user_id: string; kind: Kind; record_id: string | null; send_at: Date; attempts: number };
const fmt = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h === 0 ? `${m}분` : m === 0 ? `${h}시간` : `${h}시간 ${m}분`;
};

// 알림 큐 + 발송(#29, API 3-4). notifications·notification_prefs·push_subscriptions 소유. records 아래(타이머 시작이 예약을 부름), weeks 위.
// 발송 크론의 '타이머 켜져 있나'·그룹 요약·남은 틈 읽기는 읽기 전용 SQL(코드설계 2-1 예외). 알림은 딱 5개(kinds.ts).
@Injectable()
export class NotificationsService {
  private readonly log = new Logger(NotificationsService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly push: PushService,
    private readonly weeks: WeeksService,
  ) {}

  // 크론 한 번: 채우기 → 멈춘 것 복구 → 만료 → 집기·보내기(밀린 것도 한 번에 따라잡음)
  async dispatch(now = new Date()): Promise<DispatchResult> {
    const filled = await this.fill(now);
    const recovered = await this.recover(now);
    const expired = await this.expire(now);
    let sent = 0;
    let failed = 0;
    let canceled = 0;
    for (let round = 0; round < 10; round++) {
      const batch = await this.claim(now);
      if (batch.length === 0) break;
      for (const n of batch) {
        const r = await this.sendOne(n, now);
        if (r === 'sent') sent++;
        else if (r === 'canceled') canceled++;
        else if (r === 'failed') failed++;
      }
      if (batch.length < BATCH) break;
    }
    return { filled, sent, failed, canceled, expired, recovered };
  }

  // 1. 채우기 — 구독 있는 사람(막힘·탈퇴 아님)의 켜진 정시 알림마다 다음 발송 시각. 같은 사람·종류·시각은 한 줄(유니크).
  // 그룹 요약은 열린 그룹 멤버만. 설정 행이 없으면 DEFAULTS.
  private async fill(now: Date): Promise<number> {
    const users = (await this.db.query(
      `SELECT DISTINCT u.id FROM users u JOIN push_subscriptions s ON s.user_id = u.id WHERE u.deleted_at IS NULL AND u.disabled_at IS NULL`,
    )) as { id: string }[];
    if (users.length === 0) return 0;
    const prefs = (await this.db.query(
      `SELECT user_id, kind, enabled, weekday, hour FROM notification_prefs WHERE user_id = ANY($1::uuid[])`,
      [users.map((u) => u.id)],
    )) as { user_id: string; kind: Kind; enabled: boolean; weekday: number | null; hour: number | null }[];
    const inGroup = new Set(
      (
        (await this.db.query(
          `SELECT DISTINCT gm.user_id FROM group_members gm JOIN groups g ON g.id = gm.group_id AND g.closed_at IS NULL WHERE gm.left_at IS NULL AND gm.user_id = ANY($1::uuid[])`,
          [users.map((u) => u.id)],
        )) as { user_id: string }[]
      ).map((r) => r.user_id),
    );
    let n = 0;
    for (const u of users) {
      for (const kind of KINDS) {
        if (kind === 'timer_nag') continue; // 타이머는 시작할 때 예약
        if (kind === 'sunday_group' && !inGroup.has(u.id)) continue;
        const p = prefs.find((x) => x.user_id === u.id && x.kind === kind);
        const d = DEFAULTS[kind];
        if (!(p ? p.enabled : d.enabled)) continue;
        const sendAt = nextSendAt(p?.weekday ?? (d.weekday as number), p?.hour ?? (d.hour as number), now);
        const r = (await this.db.query(
          `INSERT INTO notifications (user_id, kind, send_at, expires_at) VALUES ($1, $2, $3, $4) ON CONFLICT ON CONSTRAINT uq_notifications_user_kind_send_at DO NOTHING RETURNING id`,
          [u.id, kind, sendAt, expiresAt(kind, sendAt)],
        )) as unknown[];
        n += r.length;
      }
    }
    return n;
  }

  // 2. 서버가 보내다 죽은 것 — sending 으로 15분 넘게 그대로면 다시 대기로
  private async recover(now: Date): Promise<number> {
    const r = (await this.db.query(
      `UPDATE notifications SET status = 'pending', claimed_at = NULL WHERE status = 'sending' AND claimed_at < $1 RETURNING id`,
      [new Date(now.getTime() - STUCK_MS)],
    )) as [unknown[], number];
    return rows(r).length;
  }

  // 5(먼저). 만료 — 월요일 알림이 화요일에 가지 않게
  private async expire(now: Date): Promise<number> {
    const r = (await this.db.query(
      `UPDATE notifications SET status = 'canceled', last_error = 'expired' WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= $1 RETURNING id`,
      [now],
    )) as [unknown[], number];
    return rows(r).length;
  }

  // 3. 집기 — 짧은 트랜잭션, SKIP LOCKED 로 크론이 겹쳐도 같은 줄은 한쪽만
  private async claim(now: Date): Promise<Claimed[]> {
    const r = (await this.db.query(
      `WITH c AS (SELECT id FROM notifications WHERE status = 'pending' AND send_at <= $1 AND (expires_at IS NULL OR expires_at > $1)
                    AND EXISTS (SELECT 1 FROM users u WHERE u.id = notifications.user_id AND u.disabled_at IS NULL AND u.deleted_at IS NULL) -- 막힌 사람 것은 안 집음 → 만료로 취소(#124)
                  ORDER BY send_at LIMIT ${BATCH} FOR UPDATE SKIP LOCKED)
       UPDATE notifications n SET status = 'sending', attempts = n.attempts + 1, claimed_at = $1 FROM c WHERE n.id = c.id
       RETURNING n.id, n.user_id, n.kind, n.record_id, n.send_at, n.attempts`,
      [now],
    )) as [Claimed[], number];
    return rows<Claimed>(r);
  }

  // 4. 보내기(트랜잭션 밖) — 그 사람 기기 전부에. 하나라도 되면 sent, 사라진 기기는 구독 삭제, 다 실패면 3번까지 다시
  private async sendOne(n: Claimed, now: Date): Promise<'sent' | 'canceled' | 'failed' | 'retry'> {
    const msg = await this.messageFor(n, now);
    if (!msg) return this.finish(n.id, 'canceled', 'not_needed');
    const subs = (await this.db.query('SELECT id, token FROM push_subscriptions WHERE user_id = $1', [n.user_id])) as {
      id: string;
      token: string;
    }[];
    if (subs.length === 0) return this.finish(n.id, 'canceled', 'no_device');
    const results = await this.push.send(
      subs.map((s) => ({ to: s.token, title: msg.title, body: msg.body, data: { kind: n.kind, url: msg.url } })),
    );
    const gone = results.filter((r) => !r.ok && r.gone).map((r) => r.to);
    if (gone.length) await this.db.query('DELETE FROM push_subscriptions WHERE token = ANY($1)', [gone]);
    if (results.some((r) => r.ok)) {
      await this.db.query(
        `UPDATE notifications SET status = 'sent', sent_at = $2, last_error = NULL, claimed_at = NULL WHERE id = $1`,
        [n.id, now],
      );
      return 'sent';
    }
    const why = results.find((r) => !r.ok) as { error: string } | undefined;
    const error = (why?.error ?? 'unknown').slice(0, 200);
    if (n.attempts < MAX_ATTEMPTS && gone.length < subs.length) {
      await this.db.query(
        `UPDATE notifications SET status = 'pending', last_error = $2, claimed_at = NULL WHERE id = $1`,
        [n.id, error],
      );
      return 'retry';
    }
    return this.finish(n.id, 'failed', error);
  }

  private async finish(id: string, status: 'canceled' | 'failed', why: string): Promise<'canceled' | 'failed'> {
    await this.db.query(`UPDATE notifications SET status = $2, last_error = $3, claimed_at = NULL WHERE id = $1`, [
      id,
      status,
      why,
    ]);
    return status;
  }

  // 알림 문구 — 보낼 때 만든다(그 순간의 틈·그룹 숫자). null 이면 보낼 필요 없음(타이머가 이미 꺼짐 등)
  private async messageFor(n: Claimed, now: Date): Promise<{ title: string; body: string; url: string } | null> {
    if (n.kind === 'sunday_review') return { title: '틈', body: '이번 주 돌아볼까요?', url: '/review' };
    if (n.kind === 'timer_nag') {
      const [r] = (await this.db.query(
        `SELECT c.name, r.started_at FROM records r JOIN challenge_members cm ON cm.id = r.member_id JOIN challenges c ON c.id = cm.challenge_id
          WHERE r.id = $1 AND r.ended_at IS NULL AND r.deleted_at IS NULL`,
        [n.record_id],
      )) as { name: string; started_at: Date }[];
      if (!r) return null; // 꺼졌거나 지움
      const h = Math.round((now.getTime() - r.started_at.getTime()) / 3_600_000);
      return { title: '틈', body: `${r.name} 타이머가 ${h}시간째 켜져 있어요 · 아직 하고 있어요?`, url: '/today' };
    }
    const [u] = (await this.db.query('SELECT types, meals_as_gap FROM users WHERE id = $1', [n.user_id])) as {
      types: string[] | null;
      meals_as_gap: boolean;
    }[];
    const weekStart = kstWeekStart(now);
    if (n.kind === 'monday_gap') {
      if (u?.types?.includes('shift'))
        return { title: '틈', body: '이번 주 근무표 넣을까요? 틈이 근무에 맞춰 계산돼요', url: '/week' };
      try {
        const w = await this.weeks.get(n.user_id, weekStart, u?.meals_as_gap ?? false);
        return { title: '틈', body: `이번 주 틈은 ${fmt(w.gap.gapMinutes)}이에요`, url: '/week' };
      } catch {
        return { title: '틈', body: '이번 주 틈을 확인해요', url: '/week' };
      }
    }
    if (n.kind === 'midweek_nudge') {
      try {
        const w = await this.weeks.get(n.user_id, weekStart, u?.meals_as_gap ?? false);
        const range = msRange(weekStart, addDays(weekStart, 6));
        const recs = (await this.db.query(
          `SELECT started_at AS "startedAt", ended_at AS "endedAt", qty FROM records WHERE user_id = $1 AND deleted_at IS NULL AND ended_at IS NOT NULL AND ended_at >= $2 AND started_at < $3`,
          [n.user_id, new Date(range.startMs), new Date(range.endMs)],
        )) as { startedAt: Date; endedAt: Date; qty: number }[];
        const left = Math.max(0, w.gap.gapMinutes - mergedMinutes(recs, range));
        return { title: '틈', body: `이번 주 남은 틈 ${fmt(left)} · 남은 목표 채워 볼까요?`, url: '/today' };
      } catch {
        return null;
      }
    }
    // sunday_group — 첫 그룹(들어온 순서)의 이번 주 기록한 사람 수
    const [g] = (await this.db.query(
      `SELECT g.id, g.name FROM groups g JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = $1 AND gm.left_at IS NULL WHERE g.closed_at IS NULL ORDER BY gm.joined_at LIMIT 1`,
      [n.user_id],
    )) as { id: string; name: string }[];
    if (!g) return null;
    const range = msRange(weekStart, addDays(weekStart, 6));
    const [c] = (await this.db.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE EXISTS (SELECT 1 FROM records r WHERE r.user_id = gm.user_id AND r.deleted_at IS NULL AND r.ended_at >= $2 AND r.ended_at < $3))::int AS done
         FROM group_members gm JOIN users u ON u.id = gm.user_id AND u.deleted_at IS NULL WHERE gm.group_id = $1 AND gm.left_at IS NULL`,
      [g.id, new Date(range.startMs), new Date(range.endMs)],
    )) as { total: number; done: number }[];
    return { title: g.name, body: `${g.name} ${c.total}명 중 ${c.done}명이 이번 주 기록했어요`, url: '/challenges' };
  }

  // 타이머 시작 때(records 가 부름) — 타이머 알림이 켜져 있고 기기가 있으면 2·4시간 두 줄
  async scheduleTimer(
    userId: string,
    recordId: string,
    startedAt: Date,
    em: EntityManager = this.db.manager,
  ): Promise<void> {
    const [p] = (await em.query(`SELECT enabled FROM notification_prefs WHERE user_id = $1 AND kind = 'timer_nag'`, [
      userId,
    ])) as { enabled: boolean }[];
    if (!(p ? p.enabled : DEFAULTS.timer_nag.enabled)) return;
    const [s] = (await em.query('SELECT 1 FROM push_subscriptions WHERE user_id = $1 LIMIT 1', [userId])) as unknown[];
    if (!s) return;
    for (const t of timerNags(startedAt)) {
      await em.query(
        `INSERT INTO notifications (user_id, kind, send_at, expires_at, record_id) VALUES ($1, 'timer_nag', $2, $3, $4) ON CONFLICT ON CONSTRAINT uq_notifications_user_kind_send_at DO NOTHING`,
        [userId, t.sendAt, t.expiresAt, recordId],
      );
    }
  }

  // 타이머 끔·지움 때 — 대기 중인 그 타이머 알림 취소(발송 때도 한 번 더 확인함)
  async cancelTimer(recordId: string, em: EntityManager = this.db.manager): Promise<void> {
    await em.query(
      `UPDATE notifications SET status = 'canceled', last_error = 'timer_stopped' WHERE record_id = $1 AND status = 'pending'`,
      [recordId],
    );
  }

  // 알림 설정(#28) — 5개 전부, 행이 없으면 기본값. 기기 수(구독)도 같이
  async prefsOf(userId: string): Promise<{
    prefs: { kind: Kind; enabled: boolean; weekday: number | null; hour: number | null }[];
    devices: number;
  }> {
    const rows = (await this.db.query('SELECT kind, enabled, hour FROM notification_prefs WHERE user_id = $1', [
      userId,
    ])) as { kind: Kind; enabled: boolean; hour: number | null }[];
    const [{ n }] = (await this.db.query('SELECT count(*)::int AS n FROM push_subscriptions WHERE user_id = $1', [
      userId,
    ])) as [{ n: number }];
    return {
      prefs: KINDS.map((kind) => {
        const r = rows.find((x) => x.kind === kind);
        const d = DEFAULTS[kind];
        return {
          kind,
          enabled: r ? r.enabled : d.enabled,
          weekday: d.weekday,
          hour: kind === 'timer_nag' ? null : (r?.hour ?? d.hour),
        };
      }),
      devices: n,
    };
  }

  // 알림 설정 저장(#28) — 켜기·끄기·정시(요일은 종류마다 고정). 바뀐 종류는 대기 중인 알림을 취소 → 다음 크론이 새 시각으로 다시 채움
  async setPrefs(userId: string, list: { kind: Kind; enabled: boolean; hour?: number }[]): Promise<void> {
    await this.db.transaction(async (em) => {
      for (const p of list) {
        const d = DEFAULTS[p.kind];
        const hour = p.kind === 'timer_nag' ? null : (p.hour ?? d.hour);
        await em.query(
          `INSERT INTO notification_prefs (user_id, kind, enabled, weekday, hour) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (user_id, kind) DO UPDATE SET enabled = EXCLUDED.enabled, weekday = EXCLUDED.weekday, hour = EXCLUDED.hour`,
          [userId, p.kind, p.enabled, d.weekday, hour],
        );
        await em.query(
          `UPDATE notifications SET status = 'canceled', last_error = 'prefs_changed' WHERE user_id = $1 AND kind = $2 AND status = 'pending'`,
          [userId, p.kind],
        );
      }
    });
  }

  // 이 기기 구독(#28) — 토큰 기준 멱등.
  // 다른 계정의 토큰이면 그 계정이 더는 못 쓸 때만 옮긴다(#124 보안 — 토큰만 알면 남의 폰 구독을 가져가 그 사람 알림을 끊을 수 있어서):
  //   탈퇴·막힘이거나, 30일 넘게 안 왔음(토큰 수명 30일 — 그 사람 로그인이 다 끝나 앱이 지우기를 못 함). 정상 로그아웃은 앱이 구독을 먼저 지운다.
  //   아니면 409 PUSH_TOKEN_TAKEN(앱이 남은 지우기를 먼저 해 보고 부름).
  async subscribe(userId: string, token: string, platform: 'ios' | 'android', now = new Date()): Promise<void> {
    const r = (await this.db.query(
      `INSERT INTO push_subscriptions AS s (user_id, token, platform, last_seen_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT ON CONSTRAINT uq_push_subscriptions_token DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, last_seen_at = EXCLUDED.last_seen_at
        WHERE s.user_id = EXCLUDED.user_id
           OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id = s.user_id AND u.deleted_at IS NULL AND u.disabled_at IS NULL AND u.last_seen_at > $5)
       RETURNING s.id`,
      [userId, token, platform, now, new Date(now.getTime() - TAKEOVER_IDLE_MS)],
    )) as unknown[] | [unknown[], number];
    if (rows(r).length === 0) throw apiError('PUSH_TOKEN_TAKEN');
  }

  // 이 기기 구독 삭제(로그아웃·끄기) — 내 것일 때만(아니면 false → 404)
  async unsubscribe(userId: string, token: string): Promise<boolean> {
    const r = (await this.db.query('DELETE FROM push_subscriptions WHERE user_id = $1 AND token = $2 RETURNING id', [
      userId,
      token,
    ])) as [unknown[], number];
    return rows(r).length > 0;
  }

  // 테스트 알림(#28 끝 기준 — 켜면 테스트 알림이 폰에 온다). 큐를 거치지 않고 바로
  async sendTest(userId: string): Promise<{ sent: number; failed: number }> {
    const subs = (await this.db.query('SELECT token FROM push_subscriptions WHERE user_id = $1', [userId])) as {
      token: string;
    }[];
    if (subs.length === 0) return { sent: 0, failed: 0 };
    const results = await this.push.send(
      subs.map((s) => ({
        to: s.token,
        title: '틈',
        body: '테스트 알림이에요 · 이렇게 와요',
        data: { kind: 'test', url: '/settings' },
      })),
    );
    const gone = results.filter((r) => !r.ok && r.gone).map((r) => r.to);
    if (gone.length) await this.db.query('DELETE FROM push_subscriptions WHERE token = ANY($1)', [gone]);
    const sent = results.filter((r) => r.ok).length;
    return { sent, failed: results.length - sent };
  }

  // 관리자 28번(#29) — 다시 보내기(실패 → 대기, 시도 0) · 취소(대기·실패 → 취소). 만료 지났으면 다시 보내기 409 NOTIFICATION_EXPIRED.
  // admin 이 admin_actions 와 한 트랜잭션(em)으로 부른다. 없으면 null.
  async adminChange(
    em: EntityManager,
    id: string,
    action: 'resend' | 'cancel',
    now: Date,
  ): Promise<{ before: string; after: string } | null> {
    const [n] = (await em.query('SELECT status, expires_at FROM notifications WHERE id = $1 FOR UPDATE', [id])) as {
      status: string;
      expires_at: Date | null;
    }[];
    if (!n) return null;
    if (action === 'resend') {
      if (n.status !== 'failed' && n.status !== 'canceled')
        throw apiError('VALIDATION', '실패·취소된 알림만 다시 보내요');
      if (n.expires_at && n.expires_at.getTime() <= now.getTime()) throw apiError('NOTIFICATION_EXPIRED');
      await em.query(
        `UPDATE notifications SET status = 'pending', attempts = 0, last_error = NULL, claimed_at = NULL WHERE id = $1`,
        [id],
      );
      return { before: n.status, after: 'pending' };
    }
    if (n.status !== 'pending' && n.status !== 'failed') throw apiError('VALIDATION', '대기·실패 알림만 취소해요');
    await em.query(`UPDATE notifications SET status = 'canceled', last_error = 'admin' WHERE id = $1`, [id]);
    return { before: n.status, after: 'canceled' };
  }

  // 정리 크론 — 보낸·취소·실패 30일 지난 것. 1000줄씩 최대 rounds 번(인프라 7장 — 긴 잠금 방지, #124)
  async cleanup(now = new Date(), rounds = 20): Promise<number> {
    const before = new Date(now.getTime() - KEEP_DAYS * 86_400_000);
    let total = 0;
    for (let i = 0; i < rounds; i++) {
      const [, n] = (await this.db.query(
        `DELETE FROM notifications WHERE id IN (SELECT id FROM notifications
          WHERE status IN ('sent', 'canceled', 'failed') AND created_at < $1 ORDER BY created_at LIMIT 1000)`,
        [before],
      )) as [unknown, number];
      total += n;
      if (n < 1000) break;
    }
    return total;
  }

  // 모든 기기에서 로그아웃(#124) — 잃어버린 폰에 알림이 더 가지 않게 구독을 지우고 대기 알림을 취소. admin AccountService 가 한 트랜잭션에서
  async dropDevices(em: EntityManager, userId: string): Promise<void> {
    await em.query('DELETE FROM push_subscriptions WHERE user_id = $1', [userId]);
    await em.query(
      `UPDATE notifications SET status = 'canceled', last_error = 'logout_all' WHERE user_id = $1 AND status = 'pending'`,
      [userId],
    );
  }

  // 탈퇴(#90 A안) — admin AccountService 가 한 트랜잭션(em)에서. 구독·설정·알림 모두
  async purgeForWithdraw(em: EntityManager, userId: string): Promise<void> {
    await em.query('DELETE FROM notifications WHERE user_id = $1', [userId]);
    await em.query('DELETE FROM push_subscriptions WHERE user_id = $1', [userId]);
    await em.query('DELETE FROM notification_prefs WHERE user_id = $1', [userId]);
  }
}

// node-postgres + TypeORM: UPDATE/DELETE … RETURNING 은 [rows, count], INSERT/SELECT 는 rows
function rows<T>(r: [T[], number] | T[]): T[] {
  return (Array.isArray(r[0]) ? r[0] : r) as T[];
}
