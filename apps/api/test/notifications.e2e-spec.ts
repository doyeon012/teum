import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { NotificationsService } from './../src/notifications/notifications.service.js';
import { PushService, type PushMessage, type PushResult } from './../src/notifications/push.js';
import { setupApp } from './../src/setup.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

// 가짜 Expo: [gone] 은 기기 사라짐, [down] 은 일시 실패, 나머지는 성공. 보낸 것을 모아 둔다
class FakePush {
  sent: PushMessage[] = [];
  async send(messages: PushMessage[]): Promise<PushResult[]> {
    this.sent.push(...messages);
    return messages.map((m) =>
      m.to.includes('[gone]')
        ? { to: m.to, ok: false, gone: true, error: 'DeviceNotRegistered' }
        : m.to.includes('[down]')
          ? { to: m.to, ok: false, gone: false, error: 'timeout' }
          : { to: m.to, ok: true },
    );
  }
}

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };
const kst = (s: string) => new Date(`${s}+09:00`);

// 알림 큐 + 발송(#29) — 끝 기준: 일요일 20시 알림이 20시대에 한 번만 온다. 크론 시각은 dispatch(now) 로 고정해 시험.
describe('알림 큐 · 발송 크론', () => {
  let app: INestApplication;
  let db: DataSource;
  let svc: NotificationsService;
  const push = new FakePush();
  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const t: Record<string, string> = {};
  const uid: Record<string, string> = {};
  const rows = async (who: string) =>
    (await db.query(
      'SELECT kind, status, send_at, last_error, attempts FROM notifications WHERE user_id = $1 ORDER BY send_at, kind',
      [uid[who]],
    )) as {
      kind: string;
      status: string;
      send_at: Date;
      last_error: string | null;
      attempts: number;
    }[];
  const sub = (who: string, token: string) =>
    db.query(`INSERT INTO push_subscriptions (user_id, token, platform) VALUES ($1, $2, 'ios')`, [uid[who], token]);

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useClass(FakeGoogle)
      .overrideProvider(PushService)
      .useValue(push)
      .compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get<DataSource>(getDataSourceToken());
    svc = app.get(NotificationsService);
    await db.query('TRUNCATE users, cron_runs CASCADE');
    for (const s of ['gina', 'hank', 'web']) {
      t[s] = (
        await http()
          .post('/v1/auth/google')
          .send({ idToken: `google:nt-${s}` })
          .expect(200)
      ).body.token as string;
      uid[s] = (await http().get('/v1/me').set(auth(t[s])).expect(200)).body.id;
      await http()
        .post('/v1/timetables')
        .set(auth(t[s]))
        .send({ blocks: [SLEEP] })
        .expect(201);
    }
    await db.query(`UPDATE users SET nickname = '지나' WHERE id = $1`, [uid.gina]);
    const g = (await http().post('/v1/groups').set(auth(t.gina)).send({ name: '아침반' }).expect(201)).body;
    await http().post(`/v1/invites/${g.inviteCode}/accept`).set(auth(t.hank)).send({}).expect(200);
    await sub('gina', 'ExponentPushToken[ok-gina-phone]');
    await sub('gina', 'ExponentPushToken[gone]'); // 지운 앱 — 보내면 사라짐
    await sub('hank', 'ExponentPushToken[down]'); // 계속 일시 실패
  });

  afterAll(async () => {
    await app.close();
  });

  it('일요일 20:05 크론 — 구독 있는 사람만 채우고, 20시 회고를 한 번 보낸다(사라진 기기는 구독 삭제)', async () => {
    const r = await svc.dispatch(kst('2026-11-08T20:05:00'));
    expect(r.sent).toBe(1);
    const g = await rows('gina');
    expect(g.map((x) => [x.kind, x.status])).toEqual([
      ['sunday_review', 'sent'],
      ['sunday_group', 'pending'], // 21:00
      ['monday_gap', 'pending'], // 월 07:00
    ]);
    expect(await rows('web')).toEqual([]); // 구독 없는 웹 사용자는 안 쌓음
    const review = push.sent.filter((m) => m.body === '이번 주 돌아볼까요?').map((m) => m.to);
    expect(review).toEqual(expect.arrayContaining(['ExponentPushToken[ok-gina-phone]', 'ExponentPushToken[gone]']));
    const [{ n }] = (await db.query(
      `SELECT count(*)::int AS n FROM push_subscriptions WHERE token = 'ExponentPushToken[gone]'`,
    )) as [{ n: number }];
    expect(n).toBe(0);
    // 같은 시각에 또 불려도(크론 겹침·재시도) 두 번 안 감
    const before = push.sent.length;
    await svc.dispatch(kst('2026-11-08T20:05:30'));
    expect(push.sent.filter((m) => m.body === '이번 주 돌아볼까요?' && !m.to.includes('[down]'))).toHaveLength(2); // gina 두 기기 그대로(다시 안 감)
    expect(push.sent.length - before).toBeLessThanOrEqual(1); // hank 재시도분만
  });

  it('일시 실패는 3번까지 다시, 그 뒤 failed — 이유가 남는다', async () => {
    await svc.dispatch(kst('2026-11-08T20:06:00'));
    await svc.dispatch(kst('2026-11-08T20:07:00'));
    const h = (await rows('hank')).find((x) => x.kind === 'sunday_review')!;
    expect(h).toMatchObject({ status: 'failed', attempts: 3, last_error: 'timeout' });
  });

  it('그룹 요약은 21시에 숫자와 함께, 월 12시가 지나면 일요일 것은 만료(화요일에 안 감), 월요일 틈은 그날 감', async () => {
    await svc.dispatch(kst('2026-11-08T21:05:00'));
    const group = push.sent.find((m) => m.title === '아침반');
    expect(group?.body).toBe('아침반 2명 중 0명이 이번 주 기록했어요');
    await db.query(
      `UPDATE notifications SET status = 'pending', send_at = $2, expires_at = $3 WHERE user_id = $1 AND kind = 'sunday_group'`,
      [uid.gina, kst('2026-11-08T21:00:00'), kst('2026-11-09T12:00:00')],
    ); // 그 시간에 크론이 못 돌았다고 치고
    await svc.dispatch(kst('2026-11-09T13:05:00'));
    const g = await rows('gina');
    expect(g.find((x) => x.kind === 'sunday_group')).toMatchObject({ status: 'canceled', last_error: 'expired' });
    expect(g.find((x) => x.kind === 'monday_gap')).toMatchObject({ status: 'sent' });
    expect(push.sent.some((m) => /^이번 주 틈은 .+이에요$/.test(m.body))).toBe(true);
  });

  it('타이머 — 켜면 2·4시간 두 줄, 2시간 뒤 이름과 함께 한 번, 끄면 남은 것 취소', async () => {
    const ch = (
      await http()
        .post('/v1/challenges')
        .set(auth(t.gina))
        .send({ name: '독서', measure: 'time', period: 'week', repeats: true, target: 120 })
        .expect(201)
    ).body.challenge.id;
    const timer = (
      await http()
        .post('/v1/timer')
        .set(auth(t.gina))
        .send({ clientEventId: '33333333-3333-4333-8333-333333333333', challengeId: ch })
        .expect(201)
    ).body.timer;
    const nags = (await db.query(
      `SELECT send_at FROM notifications WHERE kind = 'timer_nag' AND user_id = $1 ORDER BY send_at`,
      [uid.gina],
    )) as { send_at: Date }[];
    expect(nags).toHaveLength(2);
    const started = new Date(timer.startedAt).getTime();
    expect(nags.map((x) => (x.send_at.getTime() - started) / 3_600_000)).toEqual([2, 4]);
    await svc.dispatch(new Date(started + 2 * 3_600_000 + 5 * 60_000));
    expect(push.sent.some((m) => m.body === '독서 타이머가 2시간째 켜져 있어요 · 아직 하고 있어요?')).toBe(true);
    await http().post('/v1/timer/stop').set(auth(t.gina)).send({ recordId: timer.id }).expect(200);
    const left = (await db.query(
      `SELECT status, last_error FROM notifications WHERE kind = 'timer_nag' AND user_id = $1 ORDER BY send_at`,
      [uid.gina],
    )) as { status: string; last_error: string }[];
    expect(left.map((x) => x.status)).toEqual(['sent', 'canceled']);
  });

  it('관리자 28번 — 목록·다시 보내기(만료면 409)·취소, 크론 카드에 발송', async () => {
    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [uid.web]);
    // 시험의 크론 시각(11-08·09)은 실제보다 앞일 수 있어, 실패한 회고의 만료를 지금보다 과거로 — '만료면 다시 보내기 불가'를 보려고
    await db.query(
      `UPDATE notifications SET expires_at = now() - interval '1 hour' WHERE user_id = $1 AND kind = 'sunday_review'`,
      [uid.hank],
    );
    const failed = (await http().get('/v1/admin/notifications?status=failed').set(auth(t.web)).expect(200)).body;
    const hankReview = failed.items.find(
      (x: { kind: string; lastError: string }) => x.kind === 'sunday_review' && x.lastError === 'timeout',
    );
    expect(hankReview).toMatchObject({ status: 'failed', nickname: expect.any(String), expired: true });
    expect(failed.counts).toHaveProperty('pending');
    await http().get('/v1/admin/notifications').set(auth(t.hank)).expect(404); // 관리자 아님
    const expiredId = hankReview.id as string;
    expect(
      (
        await http()
          .patch(`/v1/admin/notifications/${expiredId}`)
          .set(auth(t.web))
          .send({ action: 'resend' })
          .expect(409)
      ).body.error.code,
    ).toBe('NOTIFICATION_EXPIRED');
    const pending = (await http().get('/v1/admin/notifications?status=pending').set(auth(t.web)).expect(200)).body
      .items[0];
    await http().patch(`/v1/admin/notifications/${pending.id}`).set(auth(t.web)).send({ action: 'cancel' }).expect(204);
    const [{ n }] = (await db.query(
      `SELECT count(*)::int AS n FROM admin_actions WHERE action = 'cancel_notification'`,
    )) as [{ n: number }];
    expect(n).toBe(1);
    await http().post('/v1/internal/notifications/dispatch').set('X-Cron-Secret', 'e2e-cron-secret').expect(200);
    const crons = (await http().get('/v1/admin/crons').set(auth(t.web)).expect(200)).body;
    expect(crons.find((c: { name: string }) => c.name === 'dispatch')).toMatchObject({ lastOk: true, warn: false });
  });

  it('응답은 작은 요약 한 줄(#69 — 큰 응답이면 cron-job.org 가 크론을 끔)', async () => {
    const r = await http()
      .post('/v1/internal/notifications/dispatch')
      .set('X-Cron-Secret', 'e2e-cron-secret')
      .expect(200);
    expect(JSON.stringify(r.body).length).toBeLessThan(300);
    expect(r.body).toMatchObject({ ok: true, job: 'dispatch' });
  });
  it('막힌 사람 것은 안 보냄 — 대기로 남았다가 만료(#124)', async () => {
    await db.query(`UPDATE users SET disabled_at = now() WHERE id = $1`, [uid.gina]);
    const [{ id }] = (await db.query(
      `INSERT INTO notifications (user_id, kind, send_at, expires_at, status) VALUES ($1, 'midweek_nudge', $2, $3, 'pending') RETURNING id`,
      [uid.gina, kst('2026-11-12T20:00:00'), kst('2026-11-12T23:59:00')],
    )) as [{ id: string }];
    const before = push.sent.length;
    await svc.dispatch(kst('2026-11-12T20:05:00'));
    expect(push.sent.slice(before).some((m) => m.to === 'ExponentPushToken[ok-gina-phone]')).toBe(false);
    expect((await db.query('SELECT status FROM notifications WHERE id = $1', [id]))[0].status).toBe('pending');
    await db.query(`UPDATE users SET disabled_at = NULL WHERE id = $1`, [uid.gina]);
  });
});
