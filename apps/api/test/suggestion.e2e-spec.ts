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

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };

// 앱 제안 1개(#35) — 끝 기준: 8번에 제안 카드가 하나 뜨고, 담거나 넘길 수 있다.
describe('GET /v1/challenges suggestion · POST /v1/dismissals', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  let gina: string;
  const auth = () => ({ Authorization: `Bearer ${gina}` });
  const week = async () => (await http().get('/v1/challenges').set(auth()).expect(200)).body;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useClass(FakeGoogle)
      .compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get<DataSource>(getDataSourceToken());
    await db.query('TRUNCATE users CASCADE');
    gina = (await http().post('/v1/auth/google').send({ idToken: 'google:gina' }).expect(200)).body.token as string;
    await http()
      .patch('/v1/me')
      .set(auth())
      .send({ types: ['worker'] })
      .expect(200);
    await http()
      .post('/v1/timetables')
      .set(auth())
      .send({ blocks: [SLEEP] })
      .expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  it('첫 주에 카드가 없으면 제안 없음(유형 추천 3개가 대신), 하나 만들면 제안 하나', async () => {
    expect((await week()).suggestion).toBeNull();
    await http()
      .post('/v1/challenges')
      .set(auth())
      .send({ name: '이력서', measure: 'time', period: 'week', repeats: true, target: 120 })
      .expect(201);
    const s = (await week()).suggestion;
    expect(s).not.toBeNull();
    expect(s.key).toMatch(/^suggest:[a-z_]+$/);
    expect(s.name).not.toBe('이력서'); // 이미 있는 건 안 냄
    expect(s.target).toBeGreaterThan(0);
    if (s.categoryName) expect(typeof s.categoryId).toBe('string'); // 내 대분류 id 로
    expect((await week()).suggestion.key).toBe(s.key); // 새로고침해도 같은 제안
  });

  it('담으면(같은 이름으로 만들면) 다른 제안, 괜찮아요면 이번 주엔 다시 안 뜸', async () => {
    const first = (await week()).suggestion;
    await http()
      .post('/v1/challenges')
      .set(auth())
      .send({
        name: first.name,
        measure: first.measure,
        period: first.period,
        repeats: true,
        isHabit: first.isHabit,
        target: first.target,
        categoryId: first.categoryId,
      })
      .expect(201);
    const second = (await week()).suggestion;
    expect(second?.key).not.toBe(first.key);
    if (second) {
      await http().post('/v1/dismissals').set(auth()).send({ key: second.key }).expect(204);
      await http().post('/v1/dismissals').set(auth()).send({ key: second.key, week: 'current' }).expect(204); // 멱등
      expect((await week()).suggestion?.key).not.toBe(second.key);
    }
    await http().post('/v1/dismissals').set(auth()).send({ key: 'hello' }).expect(400);
    await http().post('/v1/dismissals').set(auth()).send({ key: 'suggest:x', week: '2026-01-05' }).expect(400);
  });
});
