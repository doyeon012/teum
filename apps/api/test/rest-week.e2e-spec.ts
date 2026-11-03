import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { periodOf } from './../src/challenges/period.js';
import { addDays, kstDate, kstWeekStart } from './../src/common/kst.js';
import { weeksOfMonth } from './../src/review/aggregate.js';
import { setupApp } from './../src/setup.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };
const kst = (date: string, hhmm: string) => `${date}T${hhmm}:00+09:00`;

// 이번 주 쉬어가기(#34) — PUT /v1/weeks/{week}/rest + 쉰 주의 숫자 규칙(주 챌린지 보류 · 달 챌린지 목표 줄임).
// 확정은 2주 전 주 · 두 달 전 달로 시험한다 — 오늘이 언제든 마감이 지난 기간이라서.
describe('PUT /v1/weeks/{week}/rest · 쉬어간 주 숫자', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  let gina: string;
  let ginaId: string;
  let timetableId: string;
  const auth = () => ({ Authorization: `Bearer ${gina}` });
  const cur = kstWeekStart(new Date());
  const rest = (week: string, on: unknown) => http().put(`/v1/weeks/${week}/rest`).set(auth()).send({ on });
  const ids: Record<string, string> = {};
  const memberOf = async (challengeId: string) =>
    ((await db.query('SELECT id FROM challenge_members WHERE challenge_id = $1', [challengeId])) as { id: string }[])[0].id;
  const rec = (member: string, s: string, e: string) =>
    db.query(`INSERT INTO records (user_id, member_id, client_event_id, started_at, ended_at, qty, source, created_at) VALUES ($1, $2, $3, $4, $5, 1, 'tap', $5)`, [
      ginaId,
      member,
      randomUUID(),
      s,
      e,
    ]);

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useClass(FakeGoogle)
      .compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get<DataSource>(getDataSourceToken());
    await db.query('TRUNCATE users, cron_runs CASCADE');
    gina = (await http().post('/v1/auth/google').send({ idToken: 'google:gina' }).expect(200)).body.token as string;
    await http().post('/v1/timetables').set(auth()).send({ blocks: [SLEEP] }).expect(201);
    ginaId = (await http().get('/v1/me').set(auth()).expect(200)).body.id;
    timetableId = ((await db.query('SELECT id FROM timetables WHERE user_id = $1', [ginaId])) as { id: string }[])[0].id;
    const mk = async (body: object) => (await http().post('/v1/challenges').set(auth()).send(body).expect(201)).body.challenge.id as string;
    ids.read = await mk({ name: '독서', measure: 'time', period: 'week', repeats: true, target: 180 });
    ids.run = await mk({ name: '운동', measure: 'time', period: 'month', repeats: true, target: 600 });
  });

  afterAll(async () => {
    await app.close();
  });

  it('켜면 이번 주·오늘·회고에 쉬어감, 주 챌린지는 달성률 없이(보류), 끄면 원래대로', async () => {
    const read = await memberOf(ids.read);
    await rec(read, new Date(Date.now() - 2 * 3_600_000).toISOString(), new Date(Date.now() - 3_600_000).toISOString()); // 쉬어도 기록은 됨 — 1시간

    const on = (await rest('current', true).expect(200)).body;
    expect(on).toMatchObject({ weekStart: cur, isRest: true });
    expect((await http().get('/v1/today').set(auth()).expect(200)).body.isRest).toBe(true);
    const review = (await http().get('/v1/weeks/current/review').set(auth()).expect(200)).body;
    expect(review.isRest).toBe(true);
    const r = review.challenges.find((c: { id: string }) => c.id === ids.read);
    expect(r).toMatchObject({ achievedRate: null, shortfall: 0, progress: 60 }); // 진행은 보이고 점수만 보류

    const off = (await rest('current', false).expect(200)).body;
    expect(off.isRest).toBe(false);
    const again = (await http().get('/v1/weeks/current/review').set(auth()).expect(200)).body;
    expect(again.challenges.find((c: { id: string }) => c.id === ids.read)).toMatchObject({ achievedRate: 60 / 180, shortfall: 120 });
  });

  it('지난 주·다음 주·on 이 불리언 아님은 400, 확정된 주는 409', async () => {
    await rest(addDays(cur, -7), true).expect(400); // 지나간 주를 뒤늦게 쉬어 연속을 살리지 못하게
    await rest(addDays(cur, 7), true).expect(400);
    await rest('current', 'yes').expect(400);
    await http().put('/v1/weeks/current/rest').set(auth()).send({}).expect(400);
    await db.query('UPDATE user_weeks SET finalized_at = now() WHERE user_id = $1 AND week_start = $2', [ginaId, cur]);
    const res = await rest('current', true).expect(409);
    expect(res.body.error.code).toBe('PERIOD_FINALIZED');
    await db.query('UPDATE user_weeks SET finalized_at = NULL WHERE user_id = $1 AND week_start = $2', [ginaId, cur]);
  });

  it('확정 크론: 쉰 주의 주 챌린지는 null, 달 챌린지는 쉰 주만큼 줄인 목표로, 연속은 멈춤', async () => {
    const read = await memberOf(ids.read);
    const run = await memberOf(ids.run);
    // 주: 3주 전 기록 있음 · 2주 전 쉼(기록 1시간 있어도 보류)
    const W2 = addDays(cur, -21);
    const W = addDays(cur, -14);
    await db.query(`UPDATE users SET created_at = $1 WHERE id = $2`, [kst(addDays(W2, -40), '09:00'), ginaId]);
    for (const w of [W2, W]) {
      await db.query('INSERT INTO user_weeks (user_id, week_start, timetable_id, gap_minutes, is_rest) VALUES ($1, $2, $3, 600, $4)', [ginaId, w, timetableId, w === W]);
      await db.query('INSERT INTO member_periods (member_id, period_start, period_end, target) VALUES ($1, $2, $3, 180)', [read, w, addDays(w, 6)]);
    }
    await rec(read, kst(addDays(W2, 1), '20:00'), kst(addDays(W2, 1), '21:00'));
    await rec(read, kst(addDays(W, 1), '20:00'), kst(addDays(W, 1), '21:00'));

    // 달: 두 달 전. 첫 주를 쉼 → 목표 600 × (n−1)/n. 15일에 4시간
    const month = periodOf('month', addDays(`${kstDate(new Date()).slice(0, 7)}-01`, -40));
    const mWeeks = weeksOfMonth(month.start, month.end);
    await db.query(
      `INSERT INTO user_weeks (user_id, week_start, timetable_id, gap_minutes, is_rest, finalized_at) VALUES ($1, $2, $3, 600, true, now()) ON CONFLICT DO NOTHING`,
      [ginaId, mWeeks[0], timetableId],
    );
    await db.query('INSERT INTO member_periods (member_id, period_start, period_end, target) VALUES ($1, $2, $3, 600)', [run, month.start, month.end]);
    const mid = `${month.start.slice(0, 7)}-15`;
    await rec(run, kst(mid, '10:00'), kst(mid, '14:00'));

    await http().post('/v1/internal/periods/finalize').set('X-Cron-Secret', 'e2e-cron-secret').expect(200);

    const rate = async (member: string, start: string) =>
      ((await db.query('SELECT achieved_rate, target FROM member_periods WHERE member_id = $1 AND period_start = $2', [member, start])) as {
        achieved_rate: string | null;
        target: number;
      }[])[0];
    expect(await rate(read, W2)).toMatchObject({ achieved_rate: '0.3333' });
    expect(await rate(read, W)).toMatchObject({ achieved_rate: null, target: 180 }); // 보류 — target 칸은 그대로
    const adjusted = Math.round((600 * (mWeeks.length - 1)) / mWeeks.length); // 4주면 450, 5주면 480
    expect(await rate(run, month.start)).toMatchObject({ achieved_rate: (240 / adjusted).toFixed(4), target: 600 });

    const streak = async (w: string) =>
      ((await db.query('SELECT streak FROM user_weeks WHERE user_id = $1 AND week_start = $2', [ginaId, w])) as { streak: number }[])[0].streak;
    expect(await streak(W2)).toBe(1);
    expect(await streak(W)).toBe(1); // 쉰 주는 끊기지 않고 멈춤
  });
});
