import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { addDays, kstWeekStart } from './../src/common/kst.js';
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

// 오늘 + 3초 기록(#20). 로그인은 파일당 10회 아래로.
describe('/v1/records · /v1/today', () => {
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
  let eve: string;
  let frank: string;
  let weekGap: number;
  let days: number[];
  const ids: Record<string, string> = {};
  const today = (t: string) => http().get('/v1/today').set('Authorization', `Bearer ${t}`);
  const post = (t: string, body: object) => http().post('/v1/records').set('Authorization', `Bearer ${t}`).send({ clientEventId: randomUUID(), ...body });
  const card = async (t: string, id: string) => ((await today(t).expect(200)).body.challenges as { id: string; progress: number; estimateMinutes: number }[]).find((c) => c.id === id)!;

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
    eve = await tokenOf('eve');
    frank = await tokenOf('frank');
    await http().post('/v1/timetables').set('Authorization', `Bearer ${eve}`).send({ blocks: [SLEEP, WORK] }).expect(201);
    const w = (await http().get('/v1/weeks/current').set('Authorization', `Bearer ${eve}`).expect(200)).body;
    weekGap = w.gap.gapMinutes;
    days = w.gap.days;
  });

  afterAll(async () => {
    await app.close();
  });

  it('빈 상태: 시간표 없으면 no_timetable, 챌린지 없으면 no_challenges. 오늘 틈 몫은 요일별 틈', async () => {
    const f = await today(frank).expect(200);
    expect(f.body).toMatchObject({ empty: 'no_timetable', todayGapMinutes: null, weekGapMinutes: null, streakWeeks: 0, challenges: [] });
    const e = await today(eve).expect(200);
    const idx = (new Date(`${e.body.date}T00:00:00Z`).getUTCDay() + 6) % 7;
    expect(e.body).toMatchObject({ empty: 'no_challenges', weekStart: kstWeekStart(new Date()), todayGapMinutes: days[idx], weekGapMinutes: weekGap, weekRemainingMinutes: weekGap, lastChallengeId: null });
    expect(typeof e.body.server_now).toBe('string');
  });

  it('+15분: 멱등 저장, 진행·남은 틈·연속·마지막 챌린지가 바뀐다', async () => {
    const mk = async (body: object) => (await http().post('/v1/challenges').set('Authorization', `Bearer ${eve}`).send(body).expect(201)).body.challenge.id as string;
    ids.read = await mk({ name: '독서', measure: 'time', period: 'week', repeats: true, target: 180 });
    ids.cote = await mk({ name: '코테', measure: 'count', period: 'week', repeats: true, target: 5 });
    ids.gym = await mk({ name: '헬스', measure: 'count_min', period: 'week', repeats: true, target: 3, minSessionMinutes: 30 });
    ids.water = await mk({ name: '물', measure: 'count', period: 'week', repeats: true, target: 7, isHabit: true });

    const cid = randomUUID();
    const r1 = await http().post('/v1/records').set('Authorization', `Bearer ${eve}`).send({ clientEventId: cid, challengeId: ids.read, minutes: 15 }).expect(201);
    expect(r1.body).toMatchObject({ duplicate: false, warnings: [] });
    expect(r1.body.record).toMatchObject({ challengeId: ids.read, qty: 1, source: 'tap', minutes: 15 });
    const r2 = await http().post('/v1/records').set('Authorization', `Bearer ${eve}`).send({ clientEventId: cid, challengeId: ids.read, minutes: 60 }).expect(201);
    expect(r2.body.duplicate).toBe(true);
    expect(r2.body.record.id).toBe(r1.body.record.id);
    expect(r2.body.record.minutes).toBe(15); // 처음 것 그대로

    const t = await today(eve).expect(200);
    expect(t.body.empty).toBeNull();
    expect(t.body.weekRemainingMinutes).toBe(weekGap - 15);
    expect(t.body.streakWeeks).toBe(1);
    expect(t.body.lastChallengeId).toBe(ids.read);
    const read = t.body.challenges.find((c: { id: string }) => c.id === ids.read);
    expect(read).toMatchObject({ target: 180, progress: 15, estimateMinutes: 15, whenHint: null }); // 최근 기록 평균
    // 남은 비율 큰 순: 독서(15/180) 가 맨 앞은 아님 — 하나도 안 한 것들이 앞
    expect(t.body.challenges[t.body.challenges.length - 1].id).toBe(ids.read);
  });

  it('방금 끝: 길이를 서버가 추정(최근 평균 → 1회 최소 → 30분). 횟수·습관은 qty 로, 시간 챌린지에 qty 는 400', async () => {
    const a = await post(eve, { challengeId: ids.read }).expect(201);
    expect(a.body.record.minutes).toBe(15);
    const g = await post(eve, { challengeId: ids.gym }).expect(201);
    expect(g.body.record.minutes).toBe(30);
    expect((await card(eve, ids.gym)).progress).toBe(1);
    const c = await post(eve, { challengeId: ids.cote, qty: 2 }).expect(201);
    expect(c.body.record.minutes).toBe(0);
    expect((await card(eve, ids.cote)).progress).toBe(2);
    const h = await post(eve, { challengeId: ids.water }).expect(201);
    expect(h.body.record.minutes).toBe(0);
    expect((await card(eve, ids.water)).progress).toBe(1);
    await post(eve, { challengeId: ids.read, qty: 2 }).expect(400);
    // 횟수+최소에 최소보다 짧은 기록은 저장되지만 진행에 안 들어감
    await post(eve, { challengeId: ids.gym, minutes: 10 }).expect(201);
    expect((await card(eve, ids.gym)).progress).toBe(1);
  });

  it('목표 행이 없는 기간에 기록하면 만들어진다 — 반복이면 앞 기간 목표, 반복 껐으면 0', async () => {
    const monday = kstWeekStart(new Date());
    const lastMon = new Date(`${monday}T00:00:00+09:00`).getTime() - 7 * 86_400_000;
    const inLastWeek = new Date(lastMon + 36 * 3_600_000).toISOString(); // 지난 화요일 12:00 KST
    // 독서: 이번 주 목표 180 → 지난 주 기록 → 지난 주 행은 목표 0 (앞 기간이 없음)
    await post(eve, { challengeId: ids.read, endedAt: inLastWeek, minutes: 10 }).expect(201);
    const rows = await db.query(
      `SELECT p.period_start::text AS s, p.target FROM member_periods p JOIN challenge_members m ON m.id = p.member_id WHERE m.challenge_id = $1 ORDER BY p.period_start`,
      [ids.read],
    );
    expect(rows.map((r: { s: string; target: number }) => [r.s, r.target])).toEqual([
      [addDays(monday, -7), 0],
      [monday, 180],
    ]);
    // 코테: 반복을 끄고 이번 주 행을 지난 주로 옮기면 → 다음 기록이 만드는 행은 목표 0(이어하기 안 함).
    // 회고 '여기까지'(outcome stop)는 못 채운 양만 안 넘기는 것이라 여기 영향 없음(리뷰 10-26)
    await http().patch(`/v1/challenges/${ids.cote}`).set('Authorization', `Bearer ${eve}`).send({ repeats: false }).expect(200);
    await db.query(
      `UPDATE member_periods p SET period_start = $2, period_end = $3 FROM challenge_members m WHERE m.id = p.member_id AND m.challenge_id = $1`,
      [ids.cote, addDays(monday, -7), addDays(monday, -1)],
    );
    await db.query('DELETE FROM records r USING challenge_members m WHERE m.id = r.member_id AND m.challenge_id = $1', [ids.cote]);
    await post(eve, { challengeId: ids.cote, qty: 1 }).expect(201);
    const cur = await db.query(
      `SELECT p.target FROM member_periods p JOIN challenge_members m ON m.id = p.member_id WHERE m.challenge_id = $1 AND p.period_start = $2`,
      [ids.cote, monday],
    );
    expect(cur[0].target).toBe(0);
  });

  it('겹침은 저장하고 OVERLAP. 남은 틈은 겹침을 합쳐 뺀다. 미래·남의 것·되돌리기', async () => {
    const before = (await today(eve).expect(200)).body.weekRemainingMinutes as number;
    const end = new Date(Date.now() - 2 * 3_600_000); // 앞 테스트 기록들(지금 기준 −30분~)과 안 닿게
    const start = new Date(end.getTime() - 3_600_000);
    const x = await post(eve, { challengeId: ids.read, startedAt: start.toISOString(), endedAt: end.toISOString() }).expect(201);
    expect(x.body.warnings).toEqual([]);
    const y = await post(eve, { challengeId: ids.gym, startedAt: new Date(start.getTime() + 1_800_000).toISOString(), endedAt: new Date(end.getTime() + 1_800_000).toISOString() }).expect(201);
    expect(y.body.warnings).toEqual([{ code: 'OVERLAP', recordIds: [x.body.record.id] }]);
    const mid = (await today(eve).expect(200)).body.weekRemainingMinutes as number;
    expect(before - mid).toBeLessThanOrEqual(90); // 60 + 60 겹쳐 90 (주 경계에 걸리면 더 적을 수 있음)

    await post(eve, { challengeId: ids.read, endedAt: new Date(Date.now() + 10 * 60_000).toISOString(), minutes: 5 }).expect(422);
    await post(frank, { challengeId: ids.read, minutes: 5 }).expect(404);
    await post(eve, { challengeId: ids.read, startedAt: start.toISOString(), minutes: 5 }).expect(400);
    await post(eve, { challengeId: ids.read, endedAt: '2026-W43', minutes: 5 }).expect(400); // ISO 주 날짜 — 시각 아님
    await post(eve, { challengeId: ids.read, endedAt: '2026-10-26T10:00:00', minutes: 5 }).expect(400); // 시간대 없음
    await post(eve, { challengeId: ids.read, endedAt: new Date(Date.now() - 20 * 86_400_000).toISOString(), minutes: 5 }).expect(400); // 지난 주보다 옛날
    // 같은 ID 로 다른 챌린지를 보내도 저장된 행(원래 챌린지)을 돌려준다
    const dupId = randomUUID();
    await http().post('/v1/records').set('Authorization', `Bearer ${eve}`).send({ clientEventId: dupId, challengeId: ids.read, minutes: 5 }).expect(201);
    const dup = await http().post('/v1/records').set('Authorization', `Bearer ${eve}`).send({ clientEventId: dupId, challengeId: ids.cote, qty: 1 }).expect(201);
    expect(dup.body).toMatchObject({ duplicate: true });
    expect(dup.body.record.challengeId).toBe(ids.read);

    const del = (id: string, t = eve) => http().delete(`/v1/records/${id}`).set('Authorization', `Bearer ${t}`);
    await del(x.body.record.id, frank).expect(204); // 남의 것은 조용히 아무 일 없음
    expect((await db.query('SELECT deleted_at FROM records WHERE id = $1', [x.body.record.id]))[0].deleted_at).toBeNull();
    await del(x.body.record.id).expect(204);
    await del(x.body.record.id).expect(204);
    await del(y.body.record.id).expect(204);
    expect((await today(eve).expect(200)).body.weekRemainingMinutes).toBe(before);

    // 지운 기록 30일 정리(#124) — 30일 지난 것만 실제로 지움
    await db.query(`UPDATE records SET deleted_at = now() - interval '31 days' WHERE id = $1`, [x.body.record.id]);
    const clean = await http().post('/v1/internal/cleanup').set('X-Cron-Secret', process.env.CRON_SECRET ?? 'e2e-cron-secret').expect(200);
    expect(clean.body.note).toContain('지운 기록 1줄');
    expect(await db.query('SELECT id FROM records WHERE id = ANY($1)', [[x.body.record.id, y.body.record.id]])).toEqual([{ id: y.body.record.id }]);
  });

  it('목록(GET /records?week=): 그 주 것만, 겹침 id 포함. 고치기(PATCH): 길이·챌린지·qty, baseRev 어긋나면 409 + 서버본', async () => {
    const list = (qs = '') => http().get(`/v1/records${qs}`).set('Authorization', `Bearer ${eve}`);
    const patch = (id: string, body: object) => http().patch(`/v1/records/${id}`).set('Authorization', `Bearer ${eve}`).send(body);
    await list('?week=2026-10-20').expect(400);
    const end = new Date(Date.now() - 5 * 3_600_000);
    const a = (await post(eve, { challengeId: ids.read, endedAt: end.toISOString(), minutes: 30 }).expect(201)).body.record;
    const b = (await post(eve, { challengeId: ids.gym, endedAt: new Date(end.getTime() + 600_000).toISOString(), minutes: 30 }).expect(201)).body.record;
    const all = await list().expect(200);
    const ia = all.body.records.find((r: { id: string }) => r.id === a.id);
    expect(ia).toMatchObject({ challengeName: '독서', minutes: 30, rev: 0, overlapIds: [b.id] });
    const onlyGym = await list(`?challengeId=${ids.gym}`).expect(200);
    expect(onlyGym.body.records.every((r: { challengeId: string }) => r.challengeId === ids.gym)).toBe(true);

    // 길이만 60분으로: 끝은 그대로, 시작이 앞으로. rev 1, source edit
    const u1 = await patch(a.id, { baseRev: 0, minutes: 60 }).expect(200);
    expect(u1.body.record).toMatchObject({ minutes: 60, rev: 1, source: 'edit', endedAt: a.endedAt });
    expect(u1.body.warnings).toEqual([{ code: 'OVERLAP', recordIds: [b.id] }]);
    // 옛 rev 로 다시 고치면 409 + 서버본
    const c = await patch(a.id, { baseRev: 0, minutes: 10 }).expect(409);
    expect(c.body.error.code).toBe('RECORD_CONFLICT');
    expect(c.body.error.details.record).toMatchObject({ id: a.id, rev: 1, minutes: 60 });
    // 챌린지를 코테로 바꾸고 qty 2: 진행이 옮겨 간다. 끝만 옮기면 길이 유지
    const before = (await card(eve, ids.cote)).progress;
    const u2 = await patch(a.id, { baseRev: 1, challengeId: ids.cote, qty: 2 }).expect(200);
    expect(u2.body.record).toMatchObject({ challengeId: ids.cote, qty: 2, rev: 2 });
    expect((await card(eve, ids.cote)).progress).toBe(before + 2);
    const moved = await patch(a.id, { baseRev: 2, endedAt: new Date(end.getTime() - 3_600_000).toISOString() }).expect(200);
    expect(moved.body.record.minutes).toBe(60);
    // 시간 챌린지로 돌리면서 qty 2 는 400, 남의 것·지운 것은 404
    await patch(a.id, { baseRev: 3, challengeId: ids.read }).expect(400);
    await http().patch(`/v1/records/${a.id}`).set('Authorization', `Bearer ${frank}`).send({ baseRev: 3, minutes: 5 }).expect(404);
    await http().delete(`/v1/records/${b.id}`).set('Authorization', `Bearer ${eve}`).expect(204);
    await patch(b.id, { baseRev: 0, minutes: 5 }).expect(404);
  });

  it('고치기 더: 끝+길이 같이(폰이 보내는 모양), 미래 422, 2주 전 400, 끝낸 챌린지 404, 횟수+최소로 옮기면 짧은 건 안 셈, 빈 PATCH 는 rev 그대로', async () => {
    const patch = (id: string, body: object) => http().patch(`/v1/records/${id}`).set('Authorization', `Bearer ${eve}`).send(body);
    const end = new Date(Date.now() - 3 * 3_600_000);
    const r = (await post(eve, { challengeId: ids.read, endedAt: end.toISOString(), minutes: 20 }).expect(201)).body.record;
    const newEnd = new Date(end.getTime() - 30 * 60_000);
    const u = await patch(r.id, { baseRev: 0, endedAt: newEnd.toISOString(), minutes: 45 }).expect(200);
    expect(u.body.record).toMatchObject({ minutes: 45, rev: 1 });
    expect(new Date(u.body.record.endedAt).getTime()).toBe(newEnd.getTime());
    await patch(r.id, { baseRev: 1, endedAt: new Date(Date.now() + 10 * 60_000).toISOString() }).expect(422);
    await patch(r.id, { baseRev: 1, endedAt: new Date(Date.now() - 20 * 86_400_000).toISOString() }).expect(400);
    await patch(r.id, { baseRev: 1, minutes: 30, startedAt: newEnd.toISOString() }).expect(400);
    const same = await patch(r.id, { baseRev: 1 }).expect(200);
    expect(same.body.record.rev).toBe(1);

    const gone = (await http().post('/v1/challenges').set('Authorization', `Bearer ${eve}`).send({ name: '끝낼 것', measure: 'time', period: 'week', repeats: true, target: 60 }).expect(201)).body.challenge.id;
    await http().delete(`/v1/challenges/${gone}`).set('Authorization', `Bearer ${eve}`).expect(204);
    await patch(r.id, { baseRev: 1, challengeId: gone }).expect(404);

    // 헬스(횟수+최소 30분)로 옮기면서 10분으로: 저장은 되지만 진행엔 안 들어감
    const gym0 = (await card(eve, ids.gym)).progress;
    await patch(r.id, { baseRev: 1, challengeId: ids.gym, minutes: 10 }).expect(200);
    expect((await card(eve, ids.gym)).progress).toBe(gym0);
    await patch(r.id, { baseRev: 2, minutes: 40 }).expect(200);
    expect((await card(eve, ids.gym)).progress).toBe(gym0 + 1);
  });
});
