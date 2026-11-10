import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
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

// 설정 프로필 카드(#155) — GET /me/stats
describe('GET /v1/me/stats', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  let tok: string;
  const auth = () => ({ Authorization: `Bearer ${tok}` });

  beforeAll(async () => {
    const mf = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useClass(FakeGoogle)
      .compile();
    app = mf.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get<DataSource>(getDataSourceToken());
    await db.query('TRUNCATE users CASCADE');
    tok = (await http().post('/v1/auth/google').send({ idToken: 'google:stats' }).expect(200)).body.token as string;
  });
  afterAll(async () => {
    await app.close();
  });

  it('시간표 없으면 0 · null · 최근 6주 전부 null', async () => {
    const s = (await http().get('/v1/me/stats').set(auth()).expect(200)).body;
    expect(s).toMatchObject({ monthFilledMinutes: 0, monthRate: null, streakWeeks: 0 });
    expect(s.recent).toHaveLength(6);
    expect(s.recent.every((x: { rate: number | null }) => x.rate === null)).toBe(true);
  });

  it('이번 주 기록이 들어가면 이번 달 채운 시간 · 평균 · 연속 · 이번 주 비율', async () => {
    await http()
      .post('/v1/timetables')
      .set(auth())
      .send({ blocks: [SLEEP] })
      .expect(201);
    const ch = (
      await http()
        .post('/v1/challenges')
        .set(auth())
        .send({ name: '독서', measure: 'time', period: 'week', repeats: true, target: 600 })
        .expect(201)
    ).body.challenge.id as string;
    await http()
      .post('/v1/records')
      .set(auth())
      .send({
        clientEventId: randomUUID(),
        challengeId: ch,
        minutes: 60,
        endedAt: new Date(Date.now() - 60_000).toISOString(),
      })
      .expect(201);
    const s = (await http().get('/v1/me/stats').set(auth()).expect(200)).body;
    expect(s.monthFilledMinutes).toBe(60);
    expect(s.monthRate).toBeGreaterThan(0);
    expect(s.streakWeeks).toBe(1);
    const last = s.recent.at(-1) as { weekStart: string; rate: number | null };
    expect(last.weekStart).toBe(s.recent[5].weekStart);
    expect(last.rate).toBeGreaterThan(0);
  });
});
