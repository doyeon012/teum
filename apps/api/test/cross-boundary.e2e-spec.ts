import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { setupApp } from './../src/setup.js';
import { addDays, kstWeekStart } from './../src/common/kst.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };

// 자정·주 넘는 기록(#26) — 1행 그대로 저장하고 집계가 경계로 자른다. 로그인은 파일당 10회 아래로.
// 월 00:00~00:35 KST 엔 '이번 주 월 00:30 에 끝난 기록'이 미래라 422 — 그때는 건너뜀(리뷰 11-02)
const mondayDawn = Date.now() - Date.parse(`${kstWeekStart(new Date())}T00:00:00+09:00`) < 35 * 60_000;

describe.skipIf(mondayDawn)('자정·주 넘는 기록', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  let gina: string;
  const ids: Record<string, string> = {};
  const auth = () => ({ Authorization: `Bearer ${gina}` });
  const thisWeek = kstWeekStart(new Date());
  const lastWeek = addDays(thisWeek, -7);
  const kst = (date: string, hhmm: string) => `${date}T${hhmm}:00+09:00`;
  const post = (body: object) =>
    http()
      .post('/v1/records')
      .set(auth())
      .send({ clientEventId: randomUUID(), ...body });
  const card = async (id: string) =>
    (await http().get('/v1/today').set(auth()).expect(200)).body.challenges.find((c: { id: string }) => c.id === id);
  const reviewOf = async (week: string, id: string) =>
    (await http().get(`/v1/weeks/${week}/review`).set(auth()).expect(200)).body.challenges.find(
      (c: { id: string }) => c.id === id,
    );
  const listIds = async (week: string) =>
    ((await http().get(`/v1/records?week=${week}`).set(auth()).expect(200)).body.records as { id: string }[]).map(
      (r) => r.id,
    );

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
      .post('/v1/timetables')
      .set(auth())
      .send({ blocks: [SLEEP] })
      .expect(201);
    const mk = async (body: object) =>
      (await http().post('/v1/challenges').set(auth()).send(body).expect(201)).body.challenge.id as string;
    ids.read = await mk({ name: '독서', measure: 'time', period: 'week', repeats: true, target: 180 });
    ids.gym = await mk({
      name: '헬스',
      measure: 'count_min',
      period: 'week',
      repeats: true,
      target: 3,
      minSessionMinutes: 40,
    });
    // 지난 주에도 참여 중이었던 것처럼 지난 주 목표 행(이번 주 목표 행을 그대로 복사) — PUT 은 이번·다음 기간만이라 직접
    await db.query(
      `INSERT INTO member_periods (member_id, period_start, period_end, target, min_session_minutes)
       SELECT member_id, $1::date, $1::date + 6, target, min_session_minutes FROM member_periods WHERE period_start = $2::date`,
      [lastWeek, thisWeek],
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('일요일 23:30~월요일 00:30 시간 기록은 두 주에 30분씩', async () => {
    const r = await post({
      challengeId: ids.read,
      startedAt: kst(addDays(thisWeek, -1), '23:30'),
      endedAt: kst(thisWeek, '00:30'),
    }).expect(201);
    ids.rec = r.body.record.id;
    expect(r.body.record.minutes).toBe(60);
    // 지난주는 월 12:05 에 마감 — 그 뒤 올린 기록은 지난주 진행에 안 센다(회고 규칙). 시각과 상관없이 돌게 '끝난 그때 올린 것'으로 둔다
    await db.query(`UPDATE records SET created_at = ended_at WHERE id = $1`, [ids.rec]);
    expect((await card(ids.read)).progress).toBe(30);
    expect((await reviewOf(lastWeek, ids.read)).progress).toBe(30);
  });

  it('주 목록에는 두 주 다 보인다(겹치는 기록 기준)', async () => {
    expect(await listIds(thisWeek)).toContain(ids.rec);
    expect(await listIds(lastWeek)).toContain(ids.rec);
  });

  it('월 00:00 정각에 끝난 기록도 이번 주 목록에 — 횟수를 이번 주로 세니까(리뷰 11-02)', async () => {
    const r = await post({
      challengeId: ids.read,
      startedAt: kst(addDays(thisWeek, -1), '22:00'),
      endedAt: kst(thisWeek, '00:00'),
    }).expect(201);
    expect(await listIds(thisWeek)).toContain(r.body.record.id);
    expect(await listIds(lastWeek)).toContain(r.body.record.id);
    const zero = await post({
      challengeId: ids.read,
      startedAt: kst(thisWeek, '00:00'),
      endedAt: kst(thisWeek, '00:00'),
    }).expect(201);
    expect(await listIds(thisWeek)).toContain(zero.body.record.id);
    expect(await listIds(lastWeek)).not.toContain(zero.body.record.id); // 0분은 그 시각이 든 주 하나
  });

  it('횟수는 끝난 시각 쪽 주에만 1회 — 일요일 23:40~월요일 00:30(50분, 최소 40분)', async () => {
    await post({
      challengeId: ids.gym,
      startedAt: kst(addDays(thisWeek, -1), '23:40'),
      endedAt: kst(thisWeek, '00:30'),
    }).expect(201);
    expect((await card(ids.gym)).progress).toBe(1);
    expect((await reviewOf(lastWeek, ids.gym)).progress).toBe(0);
  });
});
