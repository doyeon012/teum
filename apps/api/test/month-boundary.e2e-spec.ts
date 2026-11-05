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

// 달을 걸친 주(#124) — 달 챌린지는 '목요일이 그 달인 주'의 기록을 센다. 2025-10 = 9/29(목 10/2) ~ 11/2(10/27 주의 일요일).
// 예전엔 1일~말일로 잘라 9/29·11/1~2 기록이 어느 달에도 안 들어갔다.
describe('달을 걸친 주 — 달 챌린지 확정', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const kst = (date: string, hhmm: string) => `${date}T${hhmm}:00+09:00`;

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('9/29·11/2 기록도 10월 목표로, 9/28·11/3 기록은 안 셈', async () => {
    const t = (await http().post('/v1/auth/google').send({ idToken: 'google:mb-gina' }).expect(200)).body
      .token as string;
    const auth = { Authorization: `Bearer ${t}` };
    await http()
      .post('/v1/timetables')
      .set(auth)
      .send({ blocks: [SLEEP] })
      .expect(201);
    const ch = (
      await http()
        .post('/v1/challenges')
        .set(auth)
        .send({ name: '독서', measure: 'time', period: 'month', repeats: true, target: 240 })
        .expect(201)
    ).body.challenge.id as string;
    const [{ id: member, user_id: userId }] = (await db.query(
      'SELECT id, user_id FROM challenge_members WHERE challenge_id = $1',
      [ch],
    )) as {
      id: string;
      user_id: string;
    }[];
    await db.query(
      `INSERT INTO member_periods (member_id, period_start, period_end, target) VALUES ($1, '2025-10-01', '2025-10-31', 240)`,
      [member],
    );
    const rec = (date: string) =>
      db.query(
        `INSERT INTO records (user_id, member_id, client_event_id, started_at, ended_at, qty, source, created_at) VALUES ($1, $2, $3, $4, $5, 1, 'tap', $5)`,
        [userId, member, randomUUID(), kst(date, '10:00'), kst(date, '11:00')],
      );
    for (const d of ['2025-09-28', '2025-09-29', '2025-10-15', '2025-11-02', '2025-11-03']) await rec(d);

    await http()
      .post('/v1/internal/periods/finalize')
      .set('X-Cron-Secret', process.env.CRON_SECRET ?? 'e2e-cron-secret')
      .expect(200);
    const [p] = (await db.query(
      `SELECT achieved_rate, finalized_at FROM member_periods WHERE member_id = $1 AND period_start = '2025-10-01'`,
      [member],
    )) as { achieved_rate: string; finalized_at: Date | null }[];
    expect(p.finalized_at).not.toBeNull();
    expect(Number(p.achieved_rate)).toBe(0.75); // 9/29 · 10/15 · 11/2 = 180분 / 240
  });
});
