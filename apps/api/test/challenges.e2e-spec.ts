import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { kstWeekStart, addDays } from './../src/common/kst.js';
import { monthAnchorOf } from './../src/challenges/period.js';
import { setupApp } from './../src/setup.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };
const WORK = { weekday: 0, startMin: 540, endMin: 1080, kind: 'fixed', label: '근무' };
const BASE = { name: '독서', measure: 'time', period: 'week', repeats: true, target: 180 };

// 챌린지 만들기 — 혼자(#18). 로그인은 파일당 10회 아래로.
describe('/v1/challenges', () => {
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
  let alice: string; // 시간표 있음
  let bob: string; // 시간표 없음
  let weekGap: number;
  const monday = kstWeekStart(new Date());
  const create = (t: string, body: object) => http().post('/v1/challenges').set('Authorization', `Bearer ${t}`).send(body);
  const patch = (t: string, id: string, body: object) => http().patch(`/v1/challenges/${id}`).set('Authorization', `Bearer ${t}`).send(body);
  const archive = (t: string, id: string) => http().delete(`/v1/challenges/${id}`).set('Authorization', `Bearer ${t}`);
  const setTarget = (t: string, id: string, start: string, body: object) =>
    http().put(`/v1/challenges/${id}/periods/${start}/target`).set('Authorization', `Bearer ${t}`).send(body);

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
    alice = await tokenOf('alice');
    bob = await tokenOf('bob');
    await http().post('/v1/timetables').set('Authorization', `Bearer ${alice}`).send({ blocks: [SLEEP, WORK] }).expect(201);
    weekGap = (await http().get('/v1/weeks/current').set('Authorization', `Bearer ${alice}`).expect(200)).body.gap.gapMinutes;
  });

  afterAll(async () => {
    await app.close();
  });

  it('만들면 참여 + 이번 주 목표가 생기고 틈을 함께 돌려준다. 틈보다 크면 OVER_GAP(저장은 됨)', async () => {
    const res = await create(alice, BASE).expect(201);
    expect(res.body.challenge).toMatchObject({ name: '독서', measure: 'time', period: 'week', repeats: true, isHabit: false, categoryId: null, archivedAt: null });
    expect(res.body.challenge.myPeriod).toMatchObject({ periodStart: monday, periodEnd: addDays(monday, 6), target: 180, minSessionMinutes: null });
    expect(res.body.warnings).toEqual([]);
    expect(res.body.gapMinutes).toBe(weekGap);
    const members = await db.query('SELECT count(*)::int AS n FROM challenge_members WHERE challenge_id = $1', [res.body.challenge.id]);
    expect(members[0].n).toBe(1);

    const over = await create(alice, { ...BASE, name: '너무 큼', target: weekGap + 30 }).expect(201);
    expect(over.body.warnings).toEqual([{ code: 'OVER_GAP' }]);
    // 습관은 틈 0분 — 같은 숫자여도 경고 없음
    const habit = await create(alice, { ...BASE, name: '물 마시기', isHabit: true, target: weekGap + 30 }).expect(201);
    expect(habit.body.warnings).toEqual([]);
  });

  it('측정 방식에 맞는 목표만: 횟수+최소는 1회 최소 필수, 나머지는 못 보냄. 횟수+최소는 횟수×최소로 틈과 비교', async () => {
    await create(alice, { ...BASE, measure: 'count_min', target: 3 }).expect(400);
    await create(alice, { ...BASE, measure: 'count', target: 3, minSessionMinutes: 30 }).expect(400);
    await create(alice, { ...BASE, measure: 'count', target: 1001 }).expect(400);
    await create(alice, { ...BASE, measure: 'time', target: 44_641 }).expect(400);
    const ok = await create(alice, { ...BASE, name: '운동', measure: 'count_min', target: 3, minSessionMinutes: 30 }).expect(201);
    expect(ok.body.challenge.myPeriod.minSessionMinutes).toBe(30);
    expect(ok.body.warnings).toEqual([]);
    const over = await create(alice, { ...BASE, name: '운동 많이', measure: 'count_min', target: Math.ceil(weekGap / 1440) + 1, minSessionMinutes: 1440 }).expect(201);
    expect(over.body.warnings).toEqual([{ code: 'OVER_GAP' }]);
  });

  it('달 챌린지: 1일~말일, 틈은 이번 주 틈 × 날수/7 어림', async () => {
    const res = await create(alice, { ...BASE, name: '한 달 독서', period: 'month', target: 600 }).expect(201);
    const anchor = monthAnchorOf(monday); // '이번 달' = 이번 주 목요일이 든 달
    const start = `${anchor.slice(0, 7)}-01`;
    expect(res.body.challenge.myPeriod.periodStart).toBe(start);
    const end: string = res.body.challenge.myPeriod.periodEnd;
    expect(end.slice(0, 7)).toBe(anchor.slice(0, 7));
    expect(addDays(end, 1).slice(8)).toBe('01');
    const days = Number(end.slice(8));
    expect(res.body.gapMinutes).toBe(Math.round((weekGap * days) / 7));
  });

  it('카테고리는 내 것만(남의 것·없는 것 404). PATCH 는 이름·카테고리·언제·반복, 측정은 목표 없이 400. 끝내기 뒤엔 404', async () => {
    const mine = (await http().get('/v1/categories').set('Authorization', `Bearer ${alice}`).expect(200)).body.categories[0].id as string;
    const bobs = (await http().get('/v1/categories').set('Authorization', `Bearer ${bob}`).expect(200)).body.categories[0].id as string;
    await create(alice, { ...BASE, categoryId: bobs }).expect(404);
    const res = await create(alice, { ...BASE, name: '코테', categoryId: mine }).expect(201);
    const id: string = res.body.challenge.id;
    expect(res.body.challenge.categoryId).toBe(mine);

    await patch(alice, id, {}).expect(400);
    await patch(alice, id, { measure: 'count' }).expect(400);
    await patch(alice, id, { categoryId: bobs }).expect(404);
    await patch(bob, id, { name: '남의 것' }).expect(404);
    const upd = await patch(alice, id, { name: '코딩 테스트', categoryId: null, repeats: false, whenHint: 'commute' }).expect(200);
    expect(upd.body).toMatchObject({ name: '코딩 테스트', categoryId: null, repeats: false, whenHint: 'commute' });
    expect(upd.body.myPeriod.target).toBe(180);

    await archive(bob, id).expect(204); // 남의 것은 조용히 아무 일 없음
    expect((await db.query('SELECT archived_at FROM challenges WHERE id = $1', [id]))[0].archived_at).toBeNull();
    await archive(alice, id).expect(204);
    await archive(alice, id).expect(204); // 멱등
    await patch(alice, id, { name: '다시' }).expect(404);
    await setTarget(alice, id, monday, { target: 60 }).expect(404);
  });

  it('재는 법(#165): 안 쓴 혼자 챌린지만 — 목표와 같이, 기록·확정 기간이 생기면 409, 그룹은 400', async () => {
    const id: string = (await create(alice, { ...BASE, name: '재는 법' }).expect(201)).body.challenge.id;
    await patch(alice, id, { target: 3 }).expect(400); // 목표만은 PUT …/target
    await patch(alice, id, { measure: 'count' }).expect(400); // 단위가 바뀌니 목표도
    await patch(alice, id, { measure: 'time', target: 60 }).expect(400); // 그대로인데 목표만
    await patch(alice, id, { measure: 'count_min', target: 2 }).expect(400); // 1회 최소 필요
    await patch(alice, id, { measure: 'count', target: 2, minSessionMinutes: 20 }).expect(400); // count 엔 최소 없음
    const card = async () =>
      ((await http().get('/v1/challenges').set('Authorization', `Bearer ${alice}`).expect(200)).body.challenges as { id: string; measureLocked: boolean }[]).find((x) => x.id === id)!;
    expect((await card()).measureLocked).toBe(false);
    const cnt = await patch(alice, id, { measure: 'count', target: 3 }).expect(200);
    expect(cnt.body).toMatchObject({ measure: 'count' });
    expect(cnt.body.myPeriod).toMatchObject({ target: 3, minSessionMinutes: null });
    const cm = await patch(alice, id, { measure: 'count_min', target: 2, minSessionMinutes: 20, name: '재는 법2' }).expect(200);
    expect(cm.body).toMatchObject({ measure: 'count_min', name: '재는 법2' });
    expect(cm.body.myPeriod).toMatchObject({ target: 2, minSessionMinutes: 20 });

    // 기록이 하나라도 생기면 못 바꿈(지우면 다시 됨)
    const rec = await http().post('/v1/records').set('Authorization', `Bearer ${alice}`).send({ clientEventId: randomUUID(), challengeId: id, qty: 1, minutes: 20 });
    expect(rec.status).toBe(201);
    const blocked = await patch(alice, id, { measure: 'time', target: 60 }).expect(409);
    expect(blocked.body.error.code).toBe('CHALLENGE_STARTED');
    expect((await card()).measureLocked).toBe(true);
    await http().delete(`/v1/records/${rec.body.record.id}`).set('Authorization', `Bearer ${alice}`).expect(204);
    await patch(alice, id, { measure: 'time', target: 60 }).expect(200);

    // 확정된 기간이 있으면 못 바꿈
    await db.query(
      `UPDATE member_periods p SET finalized_at = now() FROM challenge_members m WHERE p.member_id = m.id AND m.challenge_id = $1`,
      [id],
    );
    expect((await patch(alice, id, { measure: 'count', target: 3 }).expect(409)).body.error.code).toBe('CHALLENGE_STARTED');

    // 그룹 챌린지는 400 — 멤버마다 목표가 그 단위
    const aliceId = ((await db.query(`SELECT id FROM users WHERE google_sub = 'alice'`)) as { id: string }[])[0].id;
    const gid = ((await db.query(`INSERT INTO groups (owner_id, name, invite_code) VALUES ($1, '재는반', 'MMMMMMMMMM') RETURNING id`, [aliceId])) as { id: string }[])[0].id;
    await db.query(`INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)`, [gid, aliceId]);
    const g: string = (await create(alice, { ...BASE, name: '그룹 재는 법', scope: 'group', groupId: gid }).expect(201)).body.challenge.id;
    await patch(alice, g, { measure: 'count', target: 3 }).expect(400);
    const gcard = ((await http().get('/v1/challenges').set('Authorization', `Bearer ${alice}`).expect(200)).body.challenges as { id: string; measureLocked: boolean }[]).find((x) => x.id === g)!;
    expect(gcard.measureLocked).toBe(true);
  });

  it('기간 목표: 시작일이 월요일이 아니면 400, 이번 주는 고치고 다음 주는 새 행, 확정된 기간은 409', async () => {
    const id: string = (await create(alice, { ...BASE, name: '영어' }).expect(201)).body.challenge.id;
    await setTarget(alice, id, addDays(monday, 1), { target: 60 }).expect(400);
    await setTarget(alice, id, 'abcd', { target: 60 }).expect(400);
    await setTarget(alice, id, addDays(monday, -7), { target: 60 }).expect(400); // 지난 주·먼 주는 못 고침(주 행이 끝없이 생기지 않게)
    await setTarget(alice, id, addDays(monday, 14), { target: 60 }).expect(400);
    await setTarget(bob, id, monday, { target: 60 }).expect(404); // 남의 챌린지
    await setTarget(alice, id, monday, { target: 0 }).expect(400); // 0 은 습관만
    await setTarget(alice, id, monday, { target: 60, minSessionMinutes: 10 }).expect(400); // time 에는 최소 없음

    const cur = await setTarget(alice, id, monday, { target: 60 }).expect(200);
    expect(cur.body.challenge.myPeriod).toMatchObject({ periodStart: monday, target: 60 });
    expect(cur.body.gapMinutes).toBe(weekGap);
    const next = addDays(monday, 7);
    const nxt = await setTarget(alice, id, next, { target: weekGap + 1 }).expect(200);
    expect(nxt.body.challenge.myPeriod).toMatchObject({ periodStart: next, periodEnd: addDays(next, 6), target: weekGap + 1 });
    expect(nxt.body.warnings).toEqual([{ code: 'OVER_GAP' }]);
    const rows = await db.query(
      'SELECT count(*)::int AS n FROM member_periods p JOIN challenge_members m ON m.id = p.member_id WHERE m.challenge_id = $1',
      [id],
    );
    expect(rows[0].n).toBe(2);

    await db.query(
      'UPDATE member_periods p SET finalized_at = now() FROM challenge_members m WHERE m.id = p.member_id AND m.challenge_id = $1 AND p.period_start = $2',
      [id, monday],
    );
    const fin = await setTarget(alice, id, monday, { target: 90 }).expect(409);
    expect(fin.body.error.code).toBe('PERIOD_FINALIZED');
  });

  it('달 목표: 1일이 아니면 400, 이번 달·다음 달만', async () => {
    const id: string = (await create(alice, { ...BASE, name: '달리기', period: 'month', target: 600 }).expect(201)).body.challenge.id;
    const start = `${monthAnchorOf(monday).slice(0, 7)}-01`;
    await setTarget(alice, id, `${start.slice(0, 7)}-02`, { target: 60 }).expect(400);
    const cur = await setTarget(alice, id, start, { target: 60 }).expect(200);
    expect(cur.body.challenge.myPeriod.periodStart).toBe(start);
    const next = addDays(cur.body.challenge.myPeriod.periodEnd, 1);
    await setTarget(alice, id, next, { target: 60 }).expect(200);
    await setTarget(alice, id, addDays(next, 40).slice(0, 7) + '-01', { target: 60 }).expect(400);
  });

  it('폰이 보내는 모양 그대로: categoryId·whenHint null, 숨긴 카테고리도 OK, 횟수 0 은 습관만', async () => {
    const res = await create(alice, { ...BASE, name: '물', measure: 'count', target: 0, isHabit: true, categoryId: null, whenHint: null }).expect(201);
    expect(res.body.challenge).toMatchObject({ categoryId: null, whenHint: null, isHabit: true });
    await create(alice, { ...BASE, name: '물', measure: 'count', target: 0 }).expect(400);
    const cats = (await http().get('/v1/categories').set('Authorization', `Bearer ${alice}`).expect(200)).body.categories;
    const hid: string = cats[1].id;
    await http().patch(`/v1/categories/${hid}`).set('Authorization', `Bearer ${alice}`).send({ hidden: true }).expect(200);
    await create(alice, { ...BASE, name: '숨긴 카테고리', categoryId: hid }).expect(201);
  });

  it('정하기 화면(GET ?week=): 카드·쓰기로 한 틈·첫 주. 달 챌린지는 7/날수 만큼', async () => {
    const carol = await tokenOf('carol');
    await http().post('/v1/timetables').set('Authorization', `Bearer ${carol}`).send({ blocks: [SLEEP, WORK] }).expect(201);
    const get = (qs = '') => http().get(`/v1/challenges${qs}`).set('Authorization', `Bearer ${carol}`);
    await get('?week=2026-10-20').expect(400);
    const empty = await get().expect(200);
    expect(empty.body).toMatchObject({ weekStart: monday, gapMinutes: weekGap, usedMinutes: 0, challenges: [], pending: [], firstWeek: true });

    const cat = (await http().get('/v1/categories').set('Authorization', `Bearer ${carol}`).expect(200)).body.categories[0];
    await create(carol, { ...BASE, name: '독서', categoryId: cat.id }).expect(201);
    await create(carol, { ...BASE, name: '물', measure: 'count', target: 5, isHabit: true }).expect(201);
    const month = await create(carol, { ...BASE, name: '한 달', period: 'month', target: 3100 }).expect(201);
    const days = Number(month.body.challenge.myPeriod.periodEnd.slice(8));
    const res = await get('?week=current').expect(200);
    expect(res.body.challenges.map((c: { name: string }) => c.name)).toEqual(['독서', '물', '한 달']);
    expect(res.body.challenges[0]).toMatchObject({ categoryName: cat.name, weekUseMinutes: 180, progress: null, carried: null });
    expect(res.body.challenges[1].weekUseMinutes).toBe(0);
    const monthUse = Math.round((3100 * 7) / days);
    expect(res.body.challenges[2].weekUseMinutes).toBe(monthUse);
    expect(res.body.usedMinutes).toBe(180 + monthUse);
    expect(res.body.firstWeek).toBe(true); // 이번 주가 첫 주 — 지난 주 목표가 없으니
    expect(res.body.pending).toEqual([]);

    // 다음 주를 보면: 목표는 아직 없고, 이어하기인 것들이 대기에
    const next = addDays(monday, 7);
    const nx = await get(`?week=${next}`).expect(200);
    const weekCards = nx.body.challenges.filter((c: { period: string }) => c.period === 'week');
    expect(weekCards.every((c: { myPeriod: unknown }) => c.myPeriod === null)).toBe(true);
    const sameMonth = monthAnchorOf(next).slice(0, 7) === monthAnchorOf(monday).slice(0, 7); // 다음 주가 같은 달(목요일 기준)인지 — 달력에 따라 다름
    expect(nx.body.usedMinutes).toBe(sameMonth ? monthUse : 0);
    expect(nx.body.firstWeek).toBe(false);
    const names = nx.body.pending.map((p: { name: string; lastTarget: number }) => [p.name, p.lastTarget]);
    expect(names).toEqual(sameMonth ? [['독서', 180], ['물', 5]] : [['독서', 180], ['물', 5], ['한 달', 3100]]); // 달 챌린지는 달이 바뀔 때만 대기
  });

  it('이어하기(POST /weeks/{week}/continue): 대기를 지난 목표 그대로 깐다. 멱등. 끝낸 것·끝나면 끝은 대기 아님, 회고 여기까지는 대기 그대로', async () => {
    const dave = await tokenOf('dave');
    const get = (qs = '') => http().get(`/v1/challenges${qs}`).set('Authorization', `Bearer ${dave}`);
    const a = (await create(dave, { ...BASE, name: '이어', target: 120 }).expect(201)).body.challenge.id;
    const b = (await create(dave, { ...BASE, name: '끝', repeats: false }).expect(201)).body.challenge.id;
    const c = (await create(dave, { ...BASE, name: '그만', target: 60 }).expect(201)).body.challenge.id;
    // 세 개 다 지난 주에 만든 것처럼: 이번 주 목표를 지난 주로 옮김
    await db.query(
      `UPDATE member_periods p SET period_start = $1, period_end = $2 FROM challenge_members m WHERE m.id = p.member_id AND m.challenge_id = ANY($3::uuid[])`,
      [addDays(monday, -7), addDays(monday, -1), [a, b, c]],
    );
    await db.query(`UPDATE member_periods p SET outcome = 'stop' FROM challenge_members m WHERE m.id = p.member_id AND m.challenge_id = $1`, [c]);
    const before = await get().expect(200);
    expect(before.body.firstWeek).toBe(false);
    expect(before.body.pending.map((p: { id: string }) => p.id)).toEqual([a, c]); // c 는 회고에서 '여기까지'(못 채운 양만 안 넘김 — 챌린지는 이어짐, 리뷰 10-26)
    expect(before.body.usedMinutes).toBe(0);

    const cont = await http().post('/v1/weeks/current/continue').set('Authorization', `Bearer ${dave}`).expect(200);
    expect(cont.body.pending).toEqual([]);
    const card = cont.body.challenges.find((x: { id: string }) => x.id === a);
    expect(card.myPeriod).toMatchObject({ periodStart: monday, target: 120 });
    expect(cont.body.usedMinutes).toBe(180);
    await http().post('/v1/weeks/current/continue').set('Authorization', `Bearer ${dave}`).expect(200); // 멱등
    const rows = await db.query('SELECT count(*)::int AS n FROM member_periods p JOIN challenge_members m ON m.id = p.member_id WHERE m.challenge_id = $1', [a]);
    expect(rows[0].n).toBe(2);
    await http().post('/v1/weeks/2026-10-20/continue').set('Authorization', `Bearer ${dave}`).expect(400);
    await http().post(`/v1/weeks/${addDays(monday, -7)}/continue`).set('Authorization', `Bearer ${dave}`).expect(400); // 지난 주엔 못 깐다

    // 끝낸 것·반복 끈 것은 목록·대기에서 빠진다. 횟수+최소는 1회 최소도 같이 이어진다
    const e = (await create(dave, { ...BASE, name: '헬스', measure: 'count_min', target: 3, minSessionMinutes: 60 }).expect(201)).body.challenge.id;
    await db.query(
      `UPDATE member_periods p SET period_start = $1, period_end = $2 FROM challenge_members m WHERE m.id = p.member_id AND m.challenge_id = $3`,
      [addDays(monday, -7), addDays(monday, -1), e],
    );
    await archive(dave, b).expect(204);
    await patch(dave, c, { repeats: false }).expect(200);
    const after = await get().expect(200);
    expect(after.body.challenges.map((x: { id: string }) => x.id)).toEqual([a, c, e]);
    expect(after.body.pending.map((p: { id: string; lastMinSessionMinutes: number | null }) => [p.id, p.lastMinSessionMinutes])).toEqual([[e, 60]]);
    const cont2 = await http().post('/v1/weeks/current/continue').set('Authorization', `Bearer ${dave}`).expect(200);
    expect(cont2.body.challenges.find((x: { id: string }) => x.id === e).myPeriod).toMatchObject({ periodStart: monday, target: 3, minSessionMinutes: 60 });
  });

  it('시간표가 없는 사람도 만들 수 있다 — 틈 null, 경고 없음', async () => {
    const res = await create(bob, { ...BASE, target: 99_999 - 55_359 }).expect(201); // 44640 = 최대
    expect(res.body.gapMinutes).toBeNull();
    expect(res.body.warnings).toEqual([]);
  });
});
