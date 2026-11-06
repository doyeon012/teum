import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { PushService, type PushMessage, type PushResult } from './../src/notifications/push.js';
import { setupApp } from './../src/setup.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}
class FakePush {
  sent: PushMessage[] = [];
  async send(messages: PushMessage[]): Promise<PushResult[]> {
    this.sent.push(...messages);
    return messages.map((m) =>
      m.to.includes('gone')
        ? { to: m.to, ok: false, gone: true, error: 'DeviceNotRegistered' }
        : { to: m.to, ok: true },
    );
  }
}

const TOKEN = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]';

// 푸시 구독 + 알림 설정(#28) — 끝 기준(폰에 테스트 알림)은 기기 빌드 뒤. 여기선 서버 몫: 구독·설정·테스트 알림 보내기.
describe('PUT /v1/push-subscriptions · /v1/notification-prefs · 테스트 알림', () => {
  let app: INestApplication;
  let db: DataSource;
  const push = new FakePush();
  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  let gina: string;
  let hank: string;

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
    await db.query('TRUNCATE users CASCADE');
    gina = (await http().post('/v1/auth/google').send({ idToken: 'google:pp-gina' }).expect(200)).body.token as string;
    hank = (await http().post('/v1/auth/google').send({ idToken: 'google:pp-hank' }).expect(200)).body.token as string;
  });

  afterAll(async () => {
    await app.close();
  });

  it('설정은 처음엔 기본값 5개(주중 재촉만 꺼짐), 기기 0', async () => {
    const p = (await http().get('/v1/notification-prefs').set(auth(gina)).expect(200)).body;
    expect(p.devices).toBe(0);
    expect(
      p.prefs.map((x: { kind: string; enabled: boolean; weekday: number | null; hour: number | null }) => [
        x.kind,
        x.enabled,
        x.weekday,
        x.hour,
      ]),
    ).toEqual([
      ['sunday_review', true, 6, 20],
      ['monday_gap', true, 0, 7],
      ['timer_nag', true, null, null],
      ['sunday_group', true, 6, 21],
      ['midweek_nudge', false, 3, 20],
    ]);
  });

  it('바꾸면 저장되고(요일은 고정), 그 종류의 대기 알림은 취소 — 다음 크론이 새 시각으로', async () => {
    const uid = (await http().get('/v1/me').set(auth(gina)).expect(200)).body.id;
    await db.query(
      `INSERT INTO notifications (user_id, kind, send_at) VALUES ($1, 'sunday_review', now() + interval '1 day')`,
      [uid],
    );
    const p = (
      await http()
        .put('/v1/notification-prefs')
        .set(auth(gina))
        .send({
          prefs: [
            { kind: 'sunday_review', enabled: true, hour: 21 },
            { kind: 'midweek_nudge', enabled: true },
          ],
        })
        .expect(200)
    ).body;
    expect(p.prefs.find((x: { kind: string }) => x.kind === 'sunday_review')).toMatchObject({
      enabled: true,
      weekday: 6,
      hour: 21,
    });
    expect(p.prefs.find((x: { kind: string }) => x.kind === 'midweek_nudge')).toMatchObject({
      enabled: true,
      hour: 20,
    });
    const [{ status }] = (await db.query(`SELECT status FROM notifications WHERE user_id = $1`, [uid])) as [
      { status: string },
    ];
    expect(status).toBe('canceled');
    await http()
      .put('/v1/notification-prefs')
      .set(auth(gina))
      .send({ prefs: [{ kind: 'weekly_spam', enabled: true }] })
      .expect(400); // 5개 밖
    await http()
      .put('/v1/notification-prefs')
      .set(auth(gina))
      .send({ prefs: [{ kind: 'sunday_review', enabled: true, hour: 24 }] })
      .expect(400);
    await http()
      .put('/v1/notification-prefs')
      .set(auth(gina))
      .send({ prefs: [{ kind: 'sunday_review', enabled: true, weekday: 2 }] })
      .expect(400); // 요일은 못 바꿈
  });

  it('구독 — 토큰 기준 멱등, 지금 쓰는 다른 계정의 기기는 409(#124 보안), 그 계정이 30일 넘게 안 왔거나 막혔으면 옮김, 지우기는 내 것만', async () => {
    await http().put('/v1/push-subscriptions').set(auth(gina)).send({ token: TOKEN, platform: 'ios' }).expect(204);
    await http().put('/v1/push-subscriptions').set(auth(gina)).send({ token: TOKEN, platform: 'ios' }).expect(204);
    expect((await http().get('/v1/notification-prefs').set(auth(gina)).expect(200)).body.devices).toBe(1);
    await http()
      .put('/v1/push-subscriptions')
      .set(auth(gina))
      .send({ token: 'not-a-token', platform: 'ios' })
      .expect(400);
    await http().put('/v1/push-subscriptions').set(auth(gina)).send({ token: TOKEN, platform: 'web' }).expect(400); // 웹 푸시는 안 함
    // 같은 폰, 다른 계정 — gina 가 아직 쓰는 중(오프라인 로그아웃으로 구독이 남음)이면 못 가져감
    const taken = await http()
      .put('/v1/push-subscriptions')
      .set(auth(hank))
      .send({ token: TOKEN, platform: 'ios' })
      .expect(409);
    expect(taken.body.error.code).toBe('PUSH_TOKEN_TAKEN');
    expect((await http().get('/v1/notification-prefs').set(auth(gina)).expect(200)).body.devices).toBe(1);
    // gina 가 막혔으면 옮김
    await db.query(`UPDATE users SET disabled_at = now() WHERE google_sub = 'pp-gina'`);
    await http().put('/v1/push-subscriptions').set(auth(hank)).send({ token: TOKEN, platform: 'ios' }).expect(204);
    await db.query(`UPDATE users SET disabled_at = NULL WHERE google_sub = 'pp-gina'`);
    // hank 가 31일 안 왔으면 gina 가 다시 가져감(그 사이 hank 토큰은 다 끝남 — 앱이 지울 수 없는 구독)
    await db.query(`UPDATE users SET last_seen_at = now() - interval '31 days' WHERE google_sub = 'pp-hank'`);
    await http().put('/v1/push-subscriptions').set(auth(gina)).send({ token: TOKEN, platform: 'ios' }).expect(204);
    await db.query(`UPDATE users SET last_seen_at = now() - interval '31 days' WHERE google_sub = 'pp-gina'`);
    await http().put('/v1/push-subscriptions').set(auth(hank)).send({ token: TOKEN, platform: 'ios' }).expect(204);
    expect((await http().get('/v1/notification-prefs').set(auth(gina)).expect(200)).body.devices).toBe(0);
    await http()
      .delete(`/v1/push-subscriptions?token=${encodeURIComponent(TOKEN)}`)
      .set(auth(gina))
      .expect(404); // 이젠 hank 것
    await http()
      .delete(`/v1/push-subscriptions?token=${encodeURIComponent(TOKEN)}`)
      .set(auth(hank))
      .expect(204);
  });

  it('테스트 알림 — 내 기기 전부에 바로, 지워진 앱이면 구독도 지움', async () => {
    expect((await http().post('/v1/push-subscriptions/test').set(auth(gina)).expect(200)).body).toMatchObject({
      sent: 0,
      failed: 0,
    });
    await http().put('/v1/push-subscriptions').set(auth(gina)).send({ token: TOKEN, platform: 'ios' }).expect(204);
    await http()
      .put('/v1/push-subscriptions')
      .set(auth(gina))
      .send({ token: 'ExponentPushToken[gone-gone-gone-gone]', platform: 'android' })
      .expect(204);
    const r = (await http().post('/v1/push-subscriptions/test').set(auth(gina)).expect(200)).body;
    expect(r).toMatchObject({ sent: 1, failed: 1 });
    expect(push.sent.filter((m) => m.body.startsWith('테스트 알림')).map((m) => m.to)).toContain(TOKEN);
    expect((await http().get('/v1/notification-prefs').set(auth(gina)).expect(200)).body.devices).toBe(1);
  });
});
