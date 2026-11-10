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

// 오늘 비는 구간(#96) — GET /today 의 todayPieces. 로그인은 파일당 10회 아래로.
describe('GET /v1/today todayPieces', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  let gina: string;
  let hugo: string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useClass(FakeGoogle)
      .compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    const db = app.get<DataSource>(getDataSourceToken());
    await db.query('TRUNCATE users CASCADE');
    gina = (await http().post('/v1/auth/google').send({ idToken: 'google:gina' }).expect(200)).body.token as string;
    hugo = (await http().post('/v1/auth/google').send({ idToken: 'google:hugo' }).expect(200)).body.token as string;
    await http().post('/v1/timetables').set(auth(gina)).send({ blocks: [SLEEP] }).expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  it('시간표가 있으면 오늘 구간이 시각 순·30분 이상, 없으면 빈 배열', async () => {
    const t = (await http().get('/v1/today').set(auth(gina)).expect(200)).body;
    expect(t.todayPieces.length).toBeGreaterThan(0);
    let prev = -1;
    for (const p of t.todayPieces as { startMin: number; endMin: number; bundle: string; filledMinutes: number }[]) {
      expect(p.endMin - p.startMin).toBeGreaterThanOrEqual(30);
      expect(p.startMin).toBeGreaterThanOrEqual(prev);
      expect(['commute', 'evening', 'weekend', 'other']).toContain(p.bundle);
      prev = p.endMin;
    }
    const sum = (t.todayPieces as { startMin: number; endMin: number }[]).reduce((a, p) => a + p.endMin - p.startMin, 0);
    expect(sum).toBeLessThanOrEqual(t.todayGapMinutes); // 30분 미만 조각은 목록에서 빠짐
    expect((await http().get('/v1/today').set(auth(hugo)).expect(200)).body.todayPieces).toEqual([]);
    expect(t.weekFilledMinutes).toEqual([0, 0, 0, 0, 0, 0, 0]); // 요일별 채운 틈(#149) — 기록 전
    expect((await http().get('/v1/today').set(auth(hugo)).expect(200)).body.weekFilledMinutes).toBeNull();
    // 이번 주 조각 전부(#168) — 오늘 것은 todayPieces 와 같고, 요일별 합 = 그날 틈 조각 합
    const wp = t.weekPieces as { weekday: number; startMin: number; endMin: number; filledMinutes: number }[];
    const wdi = (new Date(`${t.date}T00:00:00Z`).getUTCDay() + 6) % 7;
    expect(wp.filter((x) => x.weekday === wdi).map((x) => [x.startMin, x.endMin])).toEqual(
      (t.todayPieces as { startMin: number; endMin: number }[]).map((x) => [x.startMin, x.endMin]),
    );
    for (const x of wp) expect(x.filledMinutes).toBe(0);
    expect((await http().get('/v1/today').set(auth(hugo)).expect(200)).body.weekPieces).toEqual([]);
  });

  it('구간 안에 기록하면 filledMinutes 가 늘어난다(겹침은 한 번만)', async () => {
    const t = (await http().get('/v1/today').set(auth(gina)).expect(200)).body;
    const challengeId = (
      await http().post('/v1/challenges').set(auth(gina)).send({ name: '독서', measure: 'time', period: 'week', repeats: true, target: 180 }).expect(201)
    ).body.challenge.id as string;
    // 지금보다 앞에서 끝나는 구간을 고른다(미래 기록은 거절되니까)
    const nowMin = Math.floor((Date.now() + 9 * 3_600_000) / 60_000) % 1440;
    const p = (t.todayPieces as { startMin: number; endMin: number }[]).find((x) => x.startMin + 20 <= nowMin);
    if (!p) {
      // 이른 새벽엔 이미 시작한 구간이 없을 수 있다 — 그때는 아무 기록 없이 채운 분이 0 인지만
      for (const x of t.todayPieces as { filledMinutes: number }[]) expect(x.filledMinutes).toBe(0);
      return;
    }
    const at = (min: number) => new Date(Date.parse(`${t.date}T00:00:00+09:00`) + min * 60_000).toISOString();
    const rec = (s: number, e: number) =>
      http().post('/v1/records').set(auth(gina)).send({ clientEventId: randomUUID(), challengeId, startedAt: at(s), endedAt: at(e) }).expect(201);
    await rec(p.startMin, p.startMin + 20);
    await rec(p.startMin + 10, p.startMin + 20); // 겹침
    const after = (await http().get('/v1/today').set(auth(gina)).expect(200)).body;
    const same = (after.todayPieces as { startMin: number; filledMinutes: number }[]).find((x) => x.startMin === p.startMin);
    expect(same?.filledMinutes).toBe(20);
    const wd = (new Date(`${t.date}T00:00:00Z`).getUTCDay() + 6) % 7;
    expect(after.weekFilledMinutes[wd]).toBe(20); // 오늘 칸 = 오늘 조각 채운 분 합
    expect((after.weekFilledMinutes as number[]).reduce((a, b) => a + b, 0)).toBe(20);
    const wpSame = (after.weekPieces as { weekday: number; startMin: number; filledMinutes: number }[]).find(
      (x) => x.weekday === wd && x.startMin === p.startMin,
    );
    expect(wpSame?.filledMinutes).toBe(20);
  });
});
