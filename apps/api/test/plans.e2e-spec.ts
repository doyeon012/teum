import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { setupApp } from './../src/setup.js';
import { addDays, kstDate, kstWeekStart } from './../src/common/kst.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

// 틈 계획(#207) — /v1/plans. 로그인은 파일당 10회 아래로.
describe('/v1/plans', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  let ann: string;
  let bob: string;
  let read: string;
  let gym: string;
  const h = (t: string) => ({ Authorization: `Bearer ${t}` });
  const thisWeek = kstWeekStart(new Date());
  const todayIdx = (Date.parse(`${kstDate(new Date())}T00:00:00Z`) - Date.parse(`${thisWeek}T00:00:00Z`)) / 86_400_000;
  const mk = async (t: string, name: string) =>
    (await http().post('/v1/challenges').set(h(t)).send({ name, measure: 'time', period: 'week', repeats: true, target: 120 }).expect(201))
      .body.challenge.id as string;
  const post = (t: string, body: object) => http().post('/v1/plans').set(h(t)).send(body);
  const list = async (t: string, week = 'current') =>
    (await http().get(`/v1/plans?week=${week}`).set(h(t)).expect(200)).body as {
      weekStart: string;
      plans: { id: string; challengeId: string; challengeName: string; weekday: number; date: string; startMin: number; endMin: number; repeats: boolean; done: boolean }[];
    };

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
    ann = (await http().post('/v1/auth/google').send({ idToken: 'google:ann' }).expect(200)).body.token as string;
    bob = (await http().post('/v1/auth/google').send({ idToken: 'google:bob' }).expect(200)).body.token as string;
    read = await mk(ann, '독서');
    gym = await mk(ann, '헬스');
  });

  afterAll(async () => {
    await app.close();
  });

  it('이번 주만 · 매주 계획을 넣으면 요일 · 시각 순으로 나오고, 다음 주에는 매주 것만', async () => {
    const once = (await post(ann, { challengeId: read, weekday: 5, startMin: 780, endMin: 900, repeats: false }).expect(201)).body;
    expect(once).toMatchObject({ challengeId: read, challengeName: '독서', weekday: 5, date: addDays(thisWeek, 5), startMin: 780, endMin: 900, repeats: false, done: false });
    await post(ann, { challengeId: gym, weekday: 1, startMin: 1180, endMin: 1320, repeats: true }).expect(201);
    const now = await list(ann);
    expect(now.weekStart).toBe(thisWeek);
    expect(now.plans.map((p) => [p.weekday, p.challengeName, p.repeats])).toEqual([
      [1, '헬스', true],
      [5, '독서', false],
    ]);
    const next = await list(ann, addDays(thisWeek, 7));
    expect(next.plans.map((p) => [p.challengeName, p.date])).toEqual([['헬스', addDays(thisWeek, 8)]]);
    const [row] = (await db.query(`SELECT week_start::text AS w FROM plans WHERE id = $1`, [once.id])) as { w: string }[];
    expect(row!.w).toBe(thisWeek);
  });

  it('같은 요일에 겹치면 409 PLAN_OVERLAP, 맞닿거나 다른 요일이면 됨', async () => {
    const hit = await post(ann, { challengeId: gym, weekday: 5, startMin: 840, endMin: 960, repeats: true }).expect(409);
    expect(hit.body.error.code).toBe('PLAN_OVERLAP');
    await post(ann, { challengeId: gym, weekday: 5, startMin: 900, endMin: 960, repeats: false }).expect(201); // 끝 = 시작은 겹침 아님
    await post(ann, { challengeId: read, weekday: 6, startMin: 840, endMin: 960, repeats: false }).expect(201);
  });

  it('잘못된 입력은 400, 남의 · 끝낸 챌린지는 404', async () => {
    await post(ann, { challengeId: read, weekday: 7, startMin: 600, endMin: 700, repeats: false }).expect(400);
    await post(ann, { challengeId: read, weekday: 0, startMin: 700, endMin: 600, repeats: false }).expect(400);
    await post(ann, { challengeId: read, weekday: 0, startMin: 600, endMin: 1441, repeats: false }).expect(400);
    await post(ann, { challengeId: read, weekday: 0, startMin: 600, endMin: 700 }).expect(400);
    await post(bob, { challengeId: read, weekday: 0, startMin: 600, endMin: 700, repeats: false }).expect(404);
    const gone = await mk(ann, '끝낼 것');
    await post(ann, { challengeId: gone, weekday: 0, startMin: 600, endMin: 700, repeats: true }).expect(201);
    expect((await list(ann)).plans.some((p) => p.challengeName === '끝낼 것')).toBe(true);
    await http().delete(`/v1/challenges/${gone}`).set(h(ann)).expect(204);
    expect((await list(ann)).plans.some((p) => p.challengeName === '끝낼 것')).toBe(false); // 끝낸 챌린지 계획은 안 보임
    await post(ann, { challengeId: gone, weekday: 2, startMin: 600, endMin: 700, repeats: false }).expect(404);
    await post(ann, { challengeId: read, weekday: 0, startMin: 600, endMin: 700, repeats: false }).expect(201); // 안 보이는 계획과는 안 겹침
  });

  it('고치기: 보낸 칸만, 겹치면 409, 남의 것은 404', async () => {
    const mine = (await list(ann)).plans.find((p) => p.weekday === 6)!;
    const put = (t: string, id: string, body: object) => http().put(`/v1/plans/${id}`).set(h(t)).send(body);
    const res = (await put(ann, mine.id, { challengeId: gym, endMin: 1000 }).expect(200)).body;
    expect(res).toMatchObject({ id: mine.id, challengeId: gym, challengeName: '헬스', startMin: 840, endMin: 1000, weekday: 6 });
    await put(ann, mine.id, { startMin: 1000 }).expect(400);
    await put(bob, mine.id, { endMin: 900 }).expect(404);
    await put(ann, randomUUID(), { endMin: 900 }).expect(404);
    const sat = (await list(ann)).plans.filter((p) => p.weekday === 5);
    await put(ann, sat[0]!.id, { endMin: 930 }).expect(409); // 13:00–15:00 을 15:30 까지 늘리면 15:00–16:00 과 겹침
    await put(ann, sat[0]!.id, { endMin: 900 }).expect(200); // 자기 자신과는 안 겹침
  });

  it('오늘 계획은 그 챌린지를 오늘 기록하면 done', async () => {
    const water = await mk(ann, '물');
    const p = (await post(ann, { challengeId: water, weekday: todayIdx, startMin: 0, endMin: 30, repeats: false }).expect(201)).body;
    expect(p.done).toBe(false);
    await http().post('/v1/records').set(h(ann)).send({ clientEventId: randomUUID(), challengeId: water, minutes: 5 }).expect(201);
    const after = (await list(ann)).plans.find((x) => x.id === p.id)!;
    expect(after.done).toBe(true);
    expect((await list(ann)).plans.filter((x) => x.challengeId === read).every((x) => !x.done)).toBe(true);
  });

  it('빼기: 204, 다시 빼면 404, 남의 것 404. 탈퇴하면 계획 행도 지워짐', async () => {
    const all = (await list(ann)).plans;
    await http().delete(`/v1/plans/${all[0]!.id}`).set(h(bob)).expect(404);
    await http().delete(`/v1/plans/${all[0]!.id}`).set(h(ann)).expect(204);
    await http().delete(`/v1/plans/${all[0]!.id}`).set(h(ann)).expect(404);
    expect((await list(ann)).plans).toHaveLength(all.length - 1);
    await http().delete('/v1/me').set(h(ann)).expect(204);
    const [{ n }] = (await db.query(`SELECT count(*)::int AS n FROM plans`)) as [{ n: number }];
    expect(n).toBe(0);
  });
});
