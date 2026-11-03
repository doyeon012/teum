import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { addDays, kstWeekStart } from './../src/common/kst.js';
import { currentMonth, monthOfWeek, shiftMonth } from './../src/monthly-goals/month.js';
import { setupApp } from './../src/setup.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };

// 월간 목표 + 월 회고(#37). 끝 기준: 이번 달 목표 3개를 쓰고 주 챌린지를 연결하면 월 회고에 합계가 나온다.
describe('/v1/monthly-goals · /v1/months/{month}/review', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  let gina: string;
  let hank: string;
  let ginaId: string;
  const auth = (t = gina) => ({ Authorization: `Bearer ${t}` });
  const cur = kstWeekStart(new Date());
  const month = currentMonth(new Date());
  const ids: Record<string, string> = {};
  const create = (body: object, t = gina) => http().post('/v1/monthly-goals').set(auth(t)).send(body);
  const linkOf = async (challengeId: string, start: string) =>
    ((await db.query('SELECT p.monthly_goal_id FROM member_periods p JOIN challenge_members m ON m.id = p.member_id WHERE m.challenge_id = $1 AND p.period_start = $2', [
      challengeId,
      start,
    ])) as { monthly_goal_id: string | null }[])[0]?.monthly_goal_id;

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
    hank = (await http().post('/v1/auth/google').send({ idToken: 'google:hank' }).expect(200)).body.token as string;
    for (const t of [gina, hank]) await http().post('/v1/timetables').set(auth(t)).send({ blocks: [SLEEP] }).expect(201);
    ginaId = (await http().get('/v1/me').set(auth()).expect(200)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('이번 달 목표 3개(문장만 · 시간 · 횟수), 다음 달은 되고 그 밖은 400', async () => {
    ids.job = (await create({ month, sentence: '이직 서류 넣기', target: 600, unit: 'minutes' }).expect(201)).body.id;
    ids.trip = (await create({ month, sentence: '제주 여행 잘 다녀오기' }).expect(201)).body.id;
    ids.gym = (await create({ month, sentence: '헬스 습관', target: 8, unit: 'count' }).expect(201)).body.id;
    const list = (await http().get('/v1/monthly-goals').set(auth()).expect(200)).body;
    expect(list.month).toBe(month);
    expect(list.goals.map((g: { sentence: string }) => g.sentence)).toEqual(['이직 서류 넣기', '제주 여행 잘 다녀오기', '헬스 습관']);

    ids.next = (await create({ month: shiftMonth(month, 1), sentence: '다음 달 것' }).expect(201)).body.id;
    expect((await http().get('/v1/monthly-goals?month=next').set(auth()).expect(200)).body.goals).toHaveLength(1);
    await create({ month: shiftMonth(month, 2), sentence: 'x' }).expect(400);
    await create({ month: shiftMonth(month, -1), sentence: 'x' }).expect(400);
    await create({ month, sentence: 'x', target: 10 }).expect(400); // 숫자만 있고 단위 없음
    await create({ month, sentence: '' }).expect(400);
    await create({ month }).expect(400);
  });

  it("고치기·'끝냈어요'·불러오기(복사), 남의 목표는 404", async () => {
    const done = (await http().patch(`/v1/monthly-goals/${ids.trip}`).set(auth()).send({ done: true }).expect(200)).body;
    expect(done.doneAt).toBeTruthy();
    const noNum = (await http().patch(`/v1/monthly-goals/${ids.gym}`).set(auth()).send({ target: null }).expect(200)).body;
    expect(noNum).toMatchObject({ target: null, unit: null });
    await http().patch(`/v1/monthly-goals/${ids.gym}`).set(auth()).send({ target: 8, unit: 'count' }).expect(200);
    const copy = (await create({ month: shiftMonth(month, 1), copyFrom: ids.job }).expect(201)).body;
    expect(copy).toMatchObject({ sentence: '이직 서류 넣기', target: 600, unit: 'minutes', doneAt: null, month: shiftMonth(month, 1) });
    await http().patch(`/v1/monthly-goals/${ids.job}`).set(auth(hank)).send({ done: true }).expect(404);
    await create({ month, copyFrom: ids.job }, hank).expect(404);
  });

  it('주 챌린지를 월 목표에 연결 — 그 달 목표만, 다음 주로 이어받고, 월 회고에 합계', async () => {
    // 다른 달 목표·남의 목표는 못 붙임
    const base = { name: '이력서', measure: 'time', period: 'week', repeats: true, target: 180 };
    await http().post('/v1/challenges').set(auth()).send({ ...base, monthlyGoalId: ids.next }).expect(monthOfWeek(cur) === shiftMonth(month, 1) ? 201 : 400);
    await http().post('/v1/challenges').set(auth(hank)).send({ ...base, monthlyGoalId: ids.job }).expect(404);
    ids.cv = (await http().post('/v1/challenges').set(auth()).send({ ...base, monthlyGoalId: ids.job }).expect(201)).body.challenge.id;
    expect(await linkOf(ids.cv, cur)).toBe(ids.job);
    // 8번 카드에 연결이 보임
    const card = (await http().get('/v1/challenges').set(auth()).expect(200)).body.challenges.find((c: { id: string }) => c.id === ids.cv);
    expect(card.myPeriod.monthlyGoalId).toBe(ids.job);

    // 다음 주 목표를 정하면 같은 달이면 연결을 이어받고, 달이 바뀌면 안 이어받는다
    const next = addDays(cur, 7);
    await http().put(`/v1/challenges/${ids.cv}/periods/${next}/target`).set(auth()).send({ target: 120 }).expect(200);
    expect(await linkOf(ids.cv, next)).toBe(monthOfWeek(next) === month ? ids.job : null);

    // 횟수 챌린지도 붙여서 기록 → 월 회고: 분·회 따로
    ids.gymCh = (await http().post('/v1/challenges').set(auth()).send({ name: '헬스', measure: 'count', period: 'week', repeats: true, target: 3, monthlyGoalId: ids.gym }).expect(201))
      .body.challenge.id;
    const member = async (cid: string) => ((await db.query('SELECT id FROM challenge_members WHERE challenge_id = $1', [cid])) as { id: string }[])[0].id;
    const rec = async (cid: string, s: Date, e: Date, qty = 1) =>
      db.query(`INSERT INTO records (user_id, member_id, client_event_id, started_at, ended_at, qty, source, created_at) VALUES ($1, $2, $3, $4, $5, $6, 'tap', $5)`, [
        ginaId,
        await member(cid),
        randomUUID(),
        s,
        e,
        qty,
      ]);
    // 이번 주 월요일 00:00 KST 이후, 지금 이전 — 언제 돌려도 이번 주·이번 달 안(월요일 00:00~01:30 사이엔 기록이 아직 미래라 앞으로 당김)
    const monday = Date.parse(`${cur}T00:00:00+09:00`);
    const end = Math.max(monday + 60 * 60_000, Math.min(Date.now() - 60_000, monday + 6 * 86_400_000));
    await rec(ids.cv, new Date(end - 60 * 60_000), new Date(end));
    await rec(ids.gymCh, new Date(end - 30 * 60_000), new Date(end - 20 * 60_000), 2);

    const r = (await http().get('/v1/months/current/review').set(auth()).expect(200)).body;
    expect(r.month).toBe(month);
    const byId = Object.fromEntries(r.goals.map((g: { id: string }) => [g.id, g]));
    if (monthOfWeek(cur) === month && cur.slice(0, 7) === month) {
      // 이번 주가 통째로 이번 달 안이면 숫자까지
      expect(byId[ids.job]).toMatchObject({ minutes: 60, count: 0, challenges: ['이력서'] });
      expect(byId[ids.gym]).toMatchObject({ minutes: 0, count: 2, challenges: ['헬스'] });
    } else {
      expect(byId[ids.job].challenges).toEqual(['이력서']);
    }
    expect(byId[ids.trip]).toMatchObject({ minutes: 0, count: 0, challenges: [] });
    expect(byId[ids.trip].doneAt).toBeTruthy();
  });

  it('달 챌린지 결과, 다음 달 회고는 400, 목표를 지우면 연결만 풀림', async () => {
    await http().post('/v1/challenges').set(auth()).send({ name: '운동', measure: 'time', period: 'month', repeats: true, target: 600 }).expect(201);
    const r = (await http().get(`/v1/months/${month}/review`).set(auth()).expect(200)).body;
    expect(r.challenges.map((c: { name: string; target: number }) => [c.name, c.target])).toEqual([['운동', 600]]);
    await http().get('/v1/months/last/review').set(auth()).expect(200);
    await http().get(`/v1/months/${shiftMonth(month, 1)}/review`).set(auth()).expect(400);
    await http().get('/v1/months/2026-13/review').set(auth()).expect(400);

    await http().delete(`/v1/monthly-goals/${ids.job}`).set(auth()).expect(204);
    expect(await linkOf(ids.cv, cur)).toBeNull();
    expect((await http().get('/v1/challenges').set(auth()).expect(200)).body.challenges.find((c: { id: string }) => c.id === ids.cv)).toBeTruthy(); // 챌린지는 그대로
  });
});
