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

// 타이머(#24) — 서버 시각 기준, 한 사람당 하나. 로그인은 파일당 10회 아래로.
describe('/v1/timer', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const tokenOf = async (sub: string) =>
    (
      await http()
        .post('/v1/auth/google')
        .send({ idToken: `google:${sub}` })
        .expect(200)
    ).body.token as string;
  let gina: string;
  let hugo: string;
  const ids: Record<string, string> = {};
  const start = (t: string, challengeId: string, clientEventId = randomUUID()) =>
    http().post('/v1/timer').set('Authorization', `Bearer ${t}`).send({ clientEventId, challengeId });
  const stop = (t: string, body: object) =>
    http().post('/v1/timer/stop').set('Authorization', `Bearer ${t}`).send(body);
  const today = (t: string) => http().get('/v1/today').set('Authorization', `Bearer ${t}`);
  // 시작 시각을 과거로 옮긴다(서버 시각으로만 시작하니 테스트에서 시간을 흘려보낼 방법)
  const backdate = (id: string, minutes: number) =>
    db.query(`UPDATE records SET started_at = now() - make_interval(mins => $2) WHERE id = $1`, [id, minutes]);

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
    gina = await tokenOf('gina');
    hugo = await tokenOf('hugo');
    await http()
      .post('/v1/timetables')
      .set('Authorization', `Bearer ${gina}`)
      .send({ blocks: [SLEEP] })
      .expect(201);
    const mk = async (body: object) =>
      (await http().post('/v1/challenges').set('Authorization', `Bearer ${gina}`).send(body).expect(201)).body.challenge
        .id as string;
    ids.read = await mk({ name: '독서', measure: 'time', period: 'week', repeats: true, target: 180 });
    ids.gym = await mk({
      name: '헬스',
      measure: 'count_min',
      period: 'week',
      repeats: true,
      target: 3,
      minSessionMinutes: 40,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('시작: 서버 시각으로 저장, 같은 ID 재전송은 한 번만, /today 에 같은 진행 중', async () => {
    const cid = randomUUID();
    const before = Date.now();
    const a = await start(gina, ids.read, cid).expect(201);
    expect(a.body.duplicate).toBe(false);
    expect(a.body.timer).toMatchObject({
      challengeId: ids.read,
      challengeName: '독서',
      measure: 'time',
      isHabit: false,
      estimateMinutes: 30,
    });
    expect(new Date(a.body.timer.startedAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
    ids.t1 = a.body.timer.id;

    const b = await start(gina, ids.read, cid).expect(201);
    expect(b.body).toMatchObject({ duplicate: true, timer: { id: ids.t1 } });
    const t = await today(gina).expect(200);
    expect(t.body.timer).toMatchObject({ id: ids.t1, challengeId: ids.read });
    expect((await today(hugo).expect(200)).body.timer).toBeNull();
  });

  it('한 사람당 하나: 다른 ID 로 동시에 시작해도 하나만, 나머지는 409 TIMER_RUNNING + 켜진 타이머', async () => {
    const res = await Promise.all([start(gina, ids.gym), start(gina, ids.read)]);
    for (const r of res) {
      expect(r.status).toBe(409);
      expect(r.body.error).toMatchObject({ code: 'TIMER_RUNNING', details: { timer: { id: ids.t1 } } });
    }
    const [{ n }] = (await db.query(
      `SELECT count(*)::int AS n FROM records r JOIN users u ON u.id = r.user_id WHERE u.google_sub = 'gina' AND r.ended_at IS NULL`,
    )) as { n: number }[];
    expect(n).toBe(1);
  });

  it('켜져 있어도 +N분은 막지 않는다. 진행·겹침에는 켜진 타이머가 안 들어간다', async () => {
    const r = await http()
      .post('/v1/records')
      .set('Authorization', `Bearer ${gina}`)
      .send({ clientEventId: randomUUID(), challengeId: ids.gym, minutes: 45 })
      .expect(201);
    expect(r.body.warnings).toEqual([]);
    const card = (await today(gina).expect(200)).body.challenges.find((c: { id: string }) => c.id === ids.read);
    expect(card.progress).toBe(0);
  });

  it('끝: 조건부 UPDATE — 두 기기가 같이 꺼도 한 번만, 다시 끄면 200 + 그 행', async () => {
    await backdate(ids.t1, 50);
    const [a, b] = await Promise.all([stop(gina, { recordId: ids.t1 }), stop(gina, { recordId: ids.t1 })]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect([a.body.duplicate, b.body.duplicate].sort()).toEqual([false, true]);
    expect(a.body.record.endedAt).toBe(b.body.record.endedAt);
    expect(a.body.record).toMatchObject({ id: ids.t1, source: 'timer', minutes: 50 });
    const t = await today(gina).expect(200);
    expect(t.body.timer).toBeNull();
    expect(t.body.challenges.find((c: { id: string }) => c.id === ids.read).progress).toBe(50);
    // 꺼졌으니 새로 켤 수 있다. 남의 것은 404
    const s = await start(gina, ids.gym).expect(201);
    ids.t2 = s.body.timer.id;
    expect(s.body.timer.estimateMinutes).toBe(40); // 1회 최소가 최근 평균(45)보다 앞
    await stop(hugo, { recordId: ids.t2 }).expect(404);
  });

  it('24번: 24시간 넘으면 422 TIMER_TOO_LONG, 고친 끝 시각으로 저장. 시작보다 앞·미래는 거절. 안 했어요 = 삭제', async () => {
    await backdate(ids.t2, 25 * 60);
    const startedAt = new Date(Date.now() - 25 * 3_600_000);
    expect((await stop(gina, { recordId: ids.t2 }).expect(422)).body.error.code).toBe('TIMER_TOO_LONG');
    await stop(gina, { recordId: ids.t2, endedAt: new Date(startedAt.getTime() - 60_000).toISOString() }).expect(400);
    await stop(gina, { recordId: ids.t2, endedAt: new Date(Date.now() + 10 * 60_000).toISOString() }).expect(422);
    await stop(gina, { recordId: ids.t2, endedAt: '2026-10-20T10:00:00' }).expect(400); // 시간대 없음
    expect((await today(gina).expect(200)).body.timer.id).toBe(ids.t2); // 실패해도 그대로 켜져 있음

    const [{ started_at }] = (await db.query(`SELECT started_at FROM records WHERE id = $1`, [ids.t2])) as {
      started_at: Date;
    }[];
    const end = new Date(started_at.getTime() + 40 * 60_000);
    const ok = await stop(gina, { recordId: ids.t2, endedAt: end.toISOString() }).expect(200);
    expect(ok.body.record).toMatchObject({ minutes: 40, endedAt: end.toISOString() });

    const s = await start(gina, ids.read).expect(201);
    await http().delete(`/v1/records/${s.body.timer.id}`).set('Authorization', `Bearer ${gina}`).expect(204);
    expect((await today(gina).expect(200)).body.timer).toBeNull();
    await stop(gina, { recordId: s.body.timer.id }).expect(404);
    await start(gina, ids.read).expect(201); // 지웠으니 다시 켤 수 있다
  });

  it('횟수만·습관 챌린지는 타이머를 켤 수 없다(400) — 폰이 숨겨도 판단은 서버', async () => {
    const water = (
      await http()
        .post('/v1/challenges')
        .set('Authorization', `Bearer ${gina}`)
        .send({ name: '물', measure: 'count', period: 'week', repeats: true, target: 8 })
        .expect(201)
    ).body.challenge.id as string;
    const r = await start(gina, water).expect(400);
    expect(r.body.error.code).toBe('VALIDATION');
  });
});
