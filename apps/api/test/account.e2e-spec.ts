import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { setupApp } from './../src/setup.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

// 설정 18번: 모든 기기 로그아웃·탈퇴. me.e2e-spec 과 파일을 나눈 이유 — 로그인 1분 10회 제한(파일마다 앱이 새로 떠서 카운터가 비워짐).
describe('POST /v1/me/logout-all · DELETE /v1/me', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const tokenOf = async (sub: string) =>
    (
      await http()
        .post('/v1/auth/google')
        .send({ idToken: `google:${sub}` })
        .expect(200)
    ).body.token as string;
  const patch = (token: string, body: object) =>
    http().patch('/v1/me').set('Authorization', `Bearer ${token}`).send(body);

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useClass(FakeGoogle)
      .compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    await app.get<DataSource>(getDataSourceToken()).query('TRUNCATE users CASCADE');
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /me/logout-all: 옛 토큰은 전부 401, 다시 로그인하면 됨', async () => {
    const t = await tokenOf('user-8');
    const t2 = await tokenOf('user-8'); // 다른 기기
    const token = 'ExponentPushToken[logoutall-1]';
    await http()
      .put('/v1/push-subscriptions')
      .set('Authorization', `Bearer ${t2}`)
      .send({ token, platform: 'ios' })
      .expect(204);
    await http().post('/v1/me/logout-all').set('Authorization', `Bearer ${t}`).expect(204);
    expect(
      await app
        .get<DataSource>(getDataSourceToken())
        .query('SELECT 1 FROM push_subscriptions WHERE token = $1', [token]),
    ).toEqual([]); // 잃어버린 폰에 알림 안 감(#124)
    await http().get('/v1/me').set('Authorization', `Bearer ${t}`).expect(401);
    await http().get('/v1/me').set('Authorization', `Bearer ${t2}`).expect(401);
    const t3 = await tokenOf('user-8');
    await http().get('/v1/me').set('Authorization', `Bearer ${t3}`).expect(200);
  });

  it('DELETE /me 탈퇴: 토큰 401, 다시 로그인은 403 LOGIN_BLOCKED, 이름·이메일 지워짐', async () => {
    const t = await tokenOf('user-9');
    await patch(t, { nickname: '떠날사람' }).expect(200);
    await http().delete('/v1/me').set('Authorization', `Bearer ${t}`).expect(204);
    await http().get('/v1/me').set('Authorization', `Bearer ${t}`).expect(401);
    const again = await http().post('/v1/auth/google').send({ idToken: 'google:user-9' }).expect(403);
    expect(again.body.error.code).toBe('LOGIN_BLOCKED');
    const ds = app.get<DataSource>(getDataSourceToken());
    const [row] = await ds.query('SELECT name, email, nickname, deleted_at FROM users WHERE google_sub = $1', [
      'user-9',
    ]);
    expect(row.name).toBeNull();
    expect(row.email).toBeNull();
    expect(row.nickname).toMatch(/^나간 사람 /);
    expect(row.deleted_at).not.toBeNull();
    // 닉네임이 풀려서 다른 사람이 쓸 수 있다
    await patch(await tokenOf('user-10'), { nickname: '떠날사람' }).expect(200);
  });
});
