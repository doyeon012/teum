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

describe('PATCH /v1/me (유형·닉네임·식사·순위)', () => {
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

  it('유형 여러 개 저장 → GET /me 에 반영, 로그인 next 가 HOME 으로', async () => {
    const t = await tokenOf('user-1');
    const res = await patch(t, { types: ['worker', 'student'] }).expect(200);
    expect(res.body.types).toEqual(['worker', 'student']);
    const me = await http().get('/v1/me').set('Authorization', `Bearer ${t}`).expect(200);
    expect(me.body.types).toEqual(['worker', 'student']);
    const again = await http().post('/v1/auth/google').send({ idToken: 'google:user-1' }).expect(200);
    expect(again.body.next).toBe('HOME');
  });

  it('건너뛰기 = 빈 배열 (null 과 구분)', async () => {
    const t = await tokenOf('user-2');
    const res = await patch(t, { types: [] }).expect(200);
    expect(res.body.types).toEqual([]);
  });

  it('custom 이면 이름 저장, custom 을 빼면 이름도 지움', async () => {
    const t = await tokenOf('user-3');
    const a = await patch(t, { types: ['custom'], customType: ' 혼자 사는 사람 ' }).expect(200);
    expect(a.body.customType).toBe('혼자 사는 사람');
    const b = await patch(t, { types: ['parent'] }).expect(200);
    expect(b.body.customType).toBeNull();
  });

  it('모르는 유형·모르는 칸은 400', async () => {
    const t = await tokenOf('user-4');
    await patch(t, { types: ['ceo'] }).expect(400);
    await patch(t, { role: 'admin' }).expect(400);
  });

  it('닉네임: 2~12자, 겹치면 409 NICKNAME_TAKEN', async () => {
    const t1 = await tokenOf('user-5');
    const t2 = await tokenOf('user-6');
    await patch(t1, { nickname: '도연' }).expect(200);
    await patch(t1, { nickname: '한' }).expect(400);
    const dup = await patch(t2, { nickname: '도연' }).expect(409);
    expect(dup.body.error.code).toBe('NICKNAME_TAKEN');
  });

  it('식사를 틈으로·순위 숨기기', async () => {
    const t = await tokenOf('user-7');
    const res = await patch(t, { mealsAsGap: true, hideFromRanking: true }).expect(200);
    expect(res.body).toMatchObject({ mealsAsGap: true, hideFromRanking: true });
  });

  it('토큰 없이는 401', () => {
    return http().patch('/v1/me').send({ types: [] }).expect(401);
  });
});
