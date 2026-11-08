import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { addDays, kstWeekStart } from './../src/common/kst.js';
import { setupApp } from './../src/setup.js';
import { RecordsService } from './../src/records/records.service.js';
import type { Requester } from './../src/challenges/challenges.service.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };

// 목표 조정 제안(#33) — /today 의 adjustment + POST /v1/weeks/{week}/adjustment.
// '목요일부터 뒤처짐(behind)'은 요일에 기대서 단위 테스트(challenges/adjust.spec.ts)로, 여기는 '틈이 줄었을 때(gap_cut)'만.
// /today 는 이번 주 수요일 낮으로 고정해 부른다 — 일요일엔 묻지 않아서(11-08 #133) 실제 오늘로 돌리면 요일 따라 갈림.
describe('목표 조정 제안 · POST /v1/weeks/{week}/adjustment', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  let gina: string;
  const auth = () => ({ Authorization: `Bearer ${gina}` });
  const cur = kstWeekStart(new Date());
  const ids: Record<string, string> = {};
  let me: Requester;
  const wednesday = new Date(`${addDays(cur, 2)}T12:00:00+09:00`);
  const today = async () => JSON.parse(JSON.stringify(await app.get(RecordsService).today(me, wednesday)));
  const adjust = (body: object, week = 'current') => http().post(`/v1/weeks/${week}/adjustment`).set(auth()).send(body);
  const busy = (days: number[]) =>
    http()
      .put('/v1/weeks/current/exceptions')
      .set(auth())
      .send({ exceptions: days.map((d) => ({ date: addDays(cur, d), startMin: 0, endMin: 1440, label: d === 0 ? '야근' : '여행', removes: false })) })
      .expect(200);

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
    await http().post('/v1/timetables').set(auth()).send({ blocks: [SLEEP] }).expect(201);
    me = { id: (await http().get('/v1/me').set(auth()).expect(200)).body.id as string, mealsAsGap: false };
    const mk = async (body: object) => (await http().post('/v1/challenges').set(auth()).send(body).expect(201)).body.challenge.id as string;
    ids.cv = await mk({ name: '이력서', measure: 'time', period: 'week', repeats: true, target: 120 });
    ids.gym = await mk({ name: '헬스', measure: 'count', period: 'week', repeats: true, target: 3 });
    ids.month = await mk({ name: '운동', measure: 'time', period: 'month', repeats: true, target: 600 });
  });

  afterAll(async () => {
    await app.close();
  });

  it('틈이 그대로면 안 묻고, 야근으로 하루가 빠지면 남은 목표를 같은 비율로 줄이자고 한다', async () => {
    expect((await today()).adjustment).toBeNull();
    await busy([0]);
    const a = (await today()).adjustment;
    const plainDay = (await http().get('/v1/weeks/current').set(auth()).expect(200)).body.plainGapMinutes as number;
    expect(a).toMatchObject({ reason: 'gap_cut', label: '야근', moreLabels: false });
    expect(a.cutMinutes).toBeGreaterThan(0); // 그날 틈 전부(깨어 있는 시간만이라 24시간보다 작음)
    expect(a.gapMinutes).toBe(plainDay - a.cutMinutes);
    const byId = Object.fromEntries(a.items.map((x: { challengeId: string }) => [x.challengeId, x]));
    expect(byId[ids.cv]).toMatchObject({ from: 120, isGroup: false });
    expect(byId[ids.cv].to).toBeLessThan(120);
    expect(byId[ids.gym]).toMatchObject({ from: 3, to: 3 }); // 횟수만은 그대로
    expect(byId[ids.month]).toBeUndefined(); // 달 챌린지는 안 다룸
  });

  it('맞추면 원래 목표·조정 시각·그때 틈이 남고, 틈이 더 줄어야 다시 묻는다', async () => {
    const a = (await today()).adjustment;
    const to = a.items.find((x: { challengeId: string }) => x.challengeId === ids.cv).to as number;
    await adjust({ action: 'apply', targets: [{ challengeId: ids.cv, target: to }] }).expect(204);
    const [p] = (await db.query(
      `SELECT p.target, p.original_target, p.adjusted_at, p.gap_at_adjust, w.gap_minutes FROM member_periods p
         JOIN challenge_members m ON m.id = p.member_id JOIN user_weeks w ON w.user_id = m.user_id AND w.week_start = p.period_start
        WHERE m.challenge_id = $1 AND p.period_start = $2`,
      [ids.cv, cur],
    )) as { target: number; original_target: number; adjusted_at: Date | null; gap_at_adjust: number; gap_minutes: number }[];
    expect(p).toMatchObject({ target: to, original_target: 120 });
    expect(p.adjusted_at).toBeTruthy();
    expect(p.gap_at_adjust).toBe(p.gap_minutes);
    expect((await today()).adjustment).toBeNull();

    // 여행으로 하루 더 → 조정 때 틈 기준으로 다시. 원래 목표는 처음 것 그대로
    await busy([0, 1]);
    const again = (await today()).adjustment;
    expect(again).toMatchObject({ reason: 'gap_cut', moreLabels: true });
    expect(again.cutMinutes).toBeGreaterThan(0); // 조정 때 틈 기준으로 줄어든 만큼(하루 몫)
    const to2 = again.items.find((x: { challengeId: string }) => x.challengeId === ids.cv).to as number;
    await adjust({ action: 'apply', targets: [{ challengeId: ids.cv, target: to2 }] }).expect(204);
    const [p2] = (await db.query(
      `SELECT p.target, p.original_target FROM member_periods p JOIN challenge_members m ON m.id = p.member_id WHERE m.challenge_id = $1 AND p.period_start = $2`,
      [ids.cv, cur],
    )) as { target: number; original_target: number }[];
    expect(p2).toEqual({ target: to2, original_target: 120 });

    // 회고에도 조정 이력
    const review = (await http().get('/v1/weeks/current/review').set(auth()).expect(200)).body;
    expect(review.challenges.find((c: { id: string }) => c.id === ids.cv)).toMatchObject({ target: to2, originalTarget: 120 });
  });

  it("'그대로'면 그 주엔 틈이 더 줄어도 다시 안 묻는다", async () => {
    await busy([0, 1, 2]);
    expect((await today()).adjustment).not.toBeNull();
    await adjust({ action: 'keep' }).expect(204);
    expect((await today()).adjustment).toBeNull();
    await busy([0, 1, 2, 3]);
    expect((await today()).adjustment).toBeNull();
  });

  it('늘리기·없는 챌린지·달 챌린지·빈 apply·이번 주 아닌 주는 막고, 확정된 주는 409', async () => {
    await adjust({ action: 'apply', targets: [{ challengeId: ids.gym, target: 4 }] }).expect(400);
    await adjust({ action: 'apply', targets: [{ challengeId: '00000000-0000-4000-8000-000000000000', target: 1 }] }).expect(404);
    await adjust({ action: 'apply', targets: [{ challengeId: ids.month, target: 100 }] }).expect(404);
    await adjust({ action: 'apply', targets: [] }).expect(400);
    await adjust({ action: 'apply' }).expect(400);
    await adjust({ action: 'shrink' }).expect(400);
    await adjust({ action: 'keep' }, addDays(cur, 7)).expect(400);
    await adjust({ action: 'keep' }, addDays(cur, -7)).expect(400);
    await db.query('UPDATE user_weeks SET finalized_at = now() WHERE week_start = $1', [cur]);
    const r = await adjust({ action: 'apply', targets: [{ challengeId: ids.gym, target: 2 }] }).expect(409);
    expect(r.body.error.code).toBe('PERIOD_FINALIZED');
  });
});
