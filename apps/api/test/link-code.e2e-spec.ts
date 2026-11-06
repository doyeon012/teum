import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { setupApp } from './../src/setup.js';
import { decodeJwt } from 'jose';
import { TokenService } from './../src/auth/token.service.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

// 앱 연결 코드(#81): 웹에서 만든 코드로 Expo Go 앱이 같은 계정에 로그인. login_events 도 같은 규칙.
describe('POST /v1/auth/link-code · POST /v1/auth/link', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const IP = '203.0.113.81';
  let web: string;
  let userId: string;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useClass(FakeGoogle)
      .compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get<DataSource>(getDataSourceToken());
    await db.query('TRUNCATE users, login_events CASCADE');
    web = (await http().post('/v1/auth/google').send({ idToken: 'google:dyeon' }).expect(200)).body.token;
    userId = (await db.query(`SELECT id FROM users WHERE google_sub = 'dyeon'`))[0].id;
  });

  afterAll(async () => {
    await app.close();
  });

  const issue = (token = web) => http().post('/v1/auth/link-code').set('Authorization', `Bearer ${token}`);
  const link = (code: string) =>
    http().post('/v1/auth/link').set('X-Forwarded-For', IP).set('X-Client', 'ios/1.0.0').send({ code });

  it('코드 만들기는 로그인해야, 코드를 넣으면 같은 사람 토큰 + login_events 성공(ios)', async () => {
    await http().post('/v1/auth/link-code').expect(401);
    const { code, expiresAt } = (await issue().expect(201)).body;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(Date.parse(expiresAt)).toBeGreaterThan(Date.now());

    const res = await link(`${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase()).expect(200);
    expect(res.body.next).toBe('TYPE');
    const me = await http().get('/v1/me').set('Authorization', `Bearer ${res.body.token}`).expect(200);
    expect(me.body.id).toBe(userId);
    const [ev] = await db.query(`SELECT result, client, user_id FROM login_events ORDER BY created_at DESC LIMIT 1`);
    expect(ev).toEqual({ result: 'success', client: 'ios/1.0.0', user_id: userId });

    await link(code).expect(401); // 한 번만
  });

  it('틀린 코드는 401 + login_events 실패(link_code), 모양이 이상하면 400', async () => {
    const res = await link('ZZZZZZZZ').expect(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
    const [ev] = await db.query(`SELECT result, reason, user_id FROM login_events ORDER BY created_at DESC LIMIT 1`);
    expect(ev).toEqual({ result: 'fail', reason: 'link_code', user_id: null });
    await link('abc').expect(400);
  });

  it('코드를 만든 뒤 모든 기기 로그아웃이면 코드도 무효 · 막힌 계정은 403', async () => {
    const { code } = (await issue().expect(201)).body;
    await http().post('/v1/me/logout-all').set('Authorization', `Bearer ${web}`).expect(204);
    await link(code).expect(401);

    web = (await http().post('/v1/auth/google').send({ idToken: 'google:dyeon' }).expect(200)).body.token;
    const second = (await issue().expect(201)).body.code;
    await db.query(`UPDATE users SET disabled_at = now() WHERE id = $1`, [userId]);
    expect((await link(second).expect(403)).body.error.code).toBe('LOGIN_BLOCKED');
  });

  it('앱 토큰은 웹 로그인 시각을 이어받는다 — 코드로 90일 상한을 늘릴 수 없음, 상한에 닿은 웹 세션의 코드는 401(#124 보안)', async () => {
    await db.query(`UPDATE users SET disabled_at = NULL WHERE id = $1`, [userId]);
    const [{ token_version: tv }] = await db.query(`SELECT token_version FROM users WHERE id = $1`, [userId]);
    const tokens = app.get(TokenService);
    const now = Math.floor(Date.now() / 1000);
    const old = now - 80 * 86400; // 80일 전에 구글 로그인한 웹
    const oldWeb = await tokens.sign(userId, tv, old);
    const { code } = (await issue(oldWeb).expect(201)).body;
    const res = await link(code).expect(200);
    const claims = decodeJwt(res.body.token);
    expect(claims.auth_time).toBe(old);
    expect(claims.exp).toBe(old + 90 * 86400); // 새로 90일이 아니라 남은 10일

    const edge = await tokens.sign(userId, tv, now - 90 * 86400 + 30, now - 60); // 상한 30초 전
    const late = (await issue(edge).expect(201)).body.code;
    await link(late).expect(401);
  });
});
