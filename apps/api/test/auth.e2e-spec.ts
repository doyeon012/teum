import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { TokenService } from './../src/auth/token.service.js';
import { setupApp } from './../src/setup.js';

// 구글 서버 대신: idToken 문자열 'google:<sub>' 를 그 사람으로 본다. 그 외는 거절.
class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: `이름 ${m[1]}` };
  }
}

describe('구글 로그인 · 인증 가드', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const login = (sub: string) =>
    http()
      .post('/v1/auth/google')
      .send({ idToken: `google:${sub}` });

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useClass(FakeGoogle)
      .compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get(getDataSourceToken());
    await db.query('TRUNCATE users CASCADE');
  });

  afterAll(async () => {
    await app.close();
  });

  it('처음 로그인하면 가입: 닉네임 틈러NNNN, next=TYPE', async () => {
    const res = await login('alice').expect(200);
    expect(res.body).toMatchObject({ next: 'TYPE', token: expect.any(String) });
    const me = await http().get('/v1/me').set('Authorization', `Bearer ${res.body.token}`).expect(200);
    expect(me.body).toMatchObject({ email: 'alice@example.com', name: '이름 alice', types: null, role: 'user' });
    expect(me.body.nickname).toMatch(/^틈러\d{4}$/);
  });

  it('두 번째 로그인은 같은 사람(행이 늘지 않음)', async () => {
    const a = await login('bob').expect(200);
    const b = await login('bob').expect(200);
    const meA = await http().get('/v1/me').set('Authorization', `Bearer ${a.body.token}`);
    const meB = await http().get('/v1/me').set('Authorization', `Bearer ${b.body.token}`);
    expect(meA.body.id).toBe(meB.body.id);
  });

  it('구글 토큰이 틀리면 401 UNAUTHENTICATED', async () => {
    const res = await http().post('/v1/auth/google').send({ idToken: 'not-a-google-token' }).expect(401);
    expect(res.body).toEqual({ error: { code: 'UNAUTHENTICATED', message: expect.any(String) } });
  });

  it('idToken 이 없으면 400', () => {
    return http().post('/v1/auth/google').send({}).expect(400);
  });

  it('토큰 없이 /v1/me 는 401', () => {
    return http().get('/v1/me').expect(401);
  });

  it('막힌 계정은 로그인 403 LOGIN_BLOCKED, 갖고 있던 토큰도 403', async () => {
    const { body } = await login('carol').expect(200);
    await db.query(`UPDATE users SET disabled_at = now() WHERE google_sub = 'carol'`);
    const res = await login('carol').expect(403);
    expect(res.body.error.code).toBe('LOGIN_BLOCKED');
    await http().get('/v1/me').set('Authorization', `Bearer ${body.token}`).expect(403);
  });

  it('token_version 을 올리면 기존 토큰은 401 (모든 기기 로그아웃)', async () => {
    const { body } = await login('dave').expect(200);
    await db.query(`UPDATE users SET token_version = token_version + 1 WHERE google_sub = 'dave'`);
    await http().get('/v1/me').set('Authorization', `Bearer ${body.token}`).expect(401);
  });

  it('만료 7일 안 토큰으로 부르면 X-New-Token', async () => {
    const { body } = await login('erin').expect(200);
    const tokens = app.get(TokenService);
    const claims = await tokens.verify(body.token);
    const now = Math.floor(Date.now() / 1000);
    const old = await tokens.sign(claims.sub, claims.tv, now - 25 * 86400, now - 25 * 86400);
    const res = await http().get('/v1/me').set('Authorization', `Bearer ${old}`).expect(200);
    expect(res.headers['x-new-token']).toEqual(expect.any(String));
  });

  it('공개 경로는 토큰 없이 된다', () => {
    return http().get('/v1/health').expect(200);
  });
});
