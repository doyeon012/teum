import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { addDays, kstWeekStart, weekStartOf } from './../src/common/kst.js';
import { RecordsService } from './../src/records/records.service.js';
import { lastClosedDay } from './../src/review/finalize.service.js';
import { ReviewService } from './../src/review/review.service.js';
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

// 주말 회고 + 기간 확정 크론(#22). 확정은 지난 주보다 옛날(cur-14, cur-21)로 시험한다 — 오늘이 월요일 오전이어도 마감이 지난 주라서.
// 요일·시각에 기대는 것(일요일 회고 끝내기, 마감 뒤 늦은 기록)은 서비스에 now 를 넣어 시험한다 — 언제 돌려도 같은 결과(리뷰 10-26).
describe('/v1/weeks/{week}/review · /v1/internal/periods/finalize', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const tokenOf = async (sub: string) => (await http().post('/v1/auth/google').send({ idToken: `google:${sub}` }).expect(200)).body.token as string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const finalize = () => http().post('/v1/internal/periods/finalize').set('X-Cron-Secret', 'e2e-cron-secret');
  const cur = kstWeekStart(new Date());
  const W2 = addDays(cur, -21);
  const W = addDays(cur, -14);
  let gina: string;
  let ginaId: string;
  let me: { id: string; mealsAsGap: boolean };
  let hankId: string;
  let jay: string;
  const ids: Record<string, string> = {};

  // 지난 기간 데이터는 API 로 못 만들어서(이번 주·지난 주만 받음) SQL 로 깐다
  const memberOf = async (challengeId: string) => ((await db.query('SELECT id FROM challenge_members WHERE challenge_id = $1', [challengeId])) as { id: string }[])[0].id;
  const period = (member: string, start: string, target: number, extra = '') =>
    db.query(`INSERT INTO member_periods (member_id, period_start, period_end, target${extra ? ', min_session_minutes' : ''}) VALUES ($1, $2, $3, $4${extra ? ', ' + extra : ''})`, [
      member,
      start,
      addDays(start, 6),
      target,
    ]);
  const rec = (userId: string, member: string, s: string, e: string, qty = 1, createdAt?: string) =>
    db.query(`INSERT INTO records (user_id, member_id, client_event_id, started_at, ended_at, qty, source, created_at) VALUES ($1, $2, $3, $4, $5, $6, 'tap', $7)`, [
      userId,
      member,
      randomUUID(),
      s,
      e,
      qty,
      createdAt ?? e,
    ]);
  const weekRow = async (userId: string, week: string) =>
    ((await db.query('SELECT gap_minutes, filled_minutes, streak, finalized_at, reviewed_at FROM user_weeks WHERE user_id = $1 AND week_start = $2', [userId, week])) as Record<string, unknown>[])[0];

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
    gina = await tokenOf('gina');
    const hank = await tokenOf('hank');
    jay = await tokenOf('jay');
    for (const t of [gina, hank, jay]) await http().post('/v1/timetables').set(auth(t)).send({ blocks: [SLEEP] }).expect(201);
    ginaId = (await http().get('/v1/me').set(auth(gina)).expect(200)).body.id;
    me = { id: ginaId, mealsAsGap: false };
    hankId = (await http().get('/v1/me').set(auth(hank)).expect(200)).body.id;
    // 3주 전부터 쓴 사람처럼
    await db.query(`UPDATE users SET created_at = $1 WHERE id = ANY($2)`, [kst(addDays(W2, -1), '09:00'), [ginaId, hankId]]);

    const cats = (await http().get('/v1/categories').set(auth(gina)).expect(200)).body.categories as { id: string; name: string }[];
    const sub = (await http().post('/v1/categories').set(auth(gina)).send({ parentId: cats[0].id, name: '소설' }).expect(201)).body.id as string;
    ids.top = cats[0].id;
    ids.topName = cats[0].name;
    const mk = async (t: string, body: object) => (await http().post('/v1/challenges').set(auth(t)).send(body).expect(201)).body.challenge.id as string;
    ids.read = await mk(gina, { name: '독서', measure: 'time', period: 'week', repeats: true, target: 180, categoryId: sub });
    ids.cote = await mk(gina, { name: '코테', measure: 'count', period: 'week', repeats: true, target: 5 });
    ids.jayRun = await mk(jay, { name: '스트레칭', measure: 'count', period: 'week', repeats: true, target: 1 }); // 횟수 — 월요일 00시에 돌려도 이번 주 안에 들어가게
    const read = await memberOf(ids.read);
    const cote = await memberOf(ids.cote);

    // 3주 전: 독서 30분. 2주 전: 독서 60+60(30분 겹침 → 90) · 코테 2회 20분 · 마감 뒤에 올린 독서 120분(안 셈)
    const timetableId = ((await db.query('SELECT id FROM timetables WHERE user_id = $1', [ginaId])) as { id: string }[])[0].id;
    for (const w of [W2, W]) {
      await db.query('INSERT INTO user_weeks (user_id, week_start, timetable_id, gap_minutes) VALUES ($1, $2, $3, 600)', [ginaId, w, timetableId]);
      await period(read, w, 180);
      await period(cote, w, 5);
    }
    await rec(ginaId, read, kst(addDays(W2, 1), '20:00'), kst(addDays(W2, 1), '20:30'));
    await rec(ginaId, read, kst(addDays(W, 2), '20:00'), kst(addDays(W, 2), '21:00'));
    await rec(ginaId, read, kst(addDays(W, 2), '20:30'), kst(addDays(W, 2), '21:30'));
    await rec(ginaId, cote, kst(addDays(W, 3), '08:00'), kst(addDays(W, 3), '08:20'), 2);
    await rec(ginaId, read, kst(addDays(W, 4), '10:00'), kst(addDays(W, 4), '12:00'), 1, kst(addDays(W, 8), '12:30'));
    // 일요일 밤에 켠 타이머를 마감(월 12시) 뒤에 끔 — 켠 시각(created_at)은 마감 전이지만 끈 시각(changed_at)이 뒤라 안 셈(#124)
    await db.query(
      `INSERT INTO records (user_id, member_id, client_event_id, started_at, ended_at, qty, source, created_at, changed_at) VALUES ($1, $2, $3, $4, $5, 1, 'timer', $4, $6)`,
      [ginaId, read, randomUUID(), kst(addDays(W, 6), '22:00'), kst(addDays(W, 6), '23:50'), kst(addDays(W, 7), '13:00')],
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('확정 크론: 채운 시간(겹침 합침, 마감 뒤 기록 뺌) · 달성률 · 연속 · 최고 연속 · 안 연 사람 주 행 · cron_runs', async () => {
    const res = await finalize().expect(200);
    expect(res.body).toMatchObject({ ok: true, job: 'finalize' });

    expect(await weekRow(ginaId, W2)).toMatchObject({ filled_minutes: 30, streak: 1 });
    expect(await weekRow(ginaId, W)).toMatchObject({ filled_minutes: 110, streak: 2 });
    const rates = (await db.query(
      `SELECT c.name, p.achieved_rate, p.finalized_at FROM member_periods p JOIN challenge_members m ON m.id = p.member_id JOIN challenges c ON c.id = m.challenge_id
        WHERE m.user_id = $1 AND p.period_start = $2 ORDER BY c.name`,
      [ginaId, W],
    )) as { name: string; achieved_rate: string; finalized_at: Date | null }[];
    expect(rates.map((r) => [r.name, r.achieved_rate])).toEqual([
      ['독서', '0.6667'], // 60+60 = 120/180 (진행은 겹쳐도 각자) — 마감 뒤 120분은 안 셈
      ['코테', '0.4000'],
    ]);
    expect(rates.every((r) => r.finalized_at)).toBe(true);
    // 이번 주 목표는 아직
    const open = (await db.query(
      'SELECT count(*)::int AS n FROM member_periods p JOIN challenge_members m ON m.id = p.member_id WHERE m.user_id = $1 AND p.period_start = $2 AND p.finalized_at IS NULL',
      [ginaId, cur],
    )) as [{ n: number }];
    expect(open[0].n).toBe(2);
    const [{ best_streak }] = (await db.query('SELECT best_streak FROM users WHERE id = $1', [ginaId])) as [{ best_streak: number }];
    expect(best_streak).toBe(2);

    // 앱을 안 연 hank 도 마감 지난 가장 최근 주 행이 생기고 연속 0으로 확정
    const lastWeek = weekStartOf(addDays(lastClosedDay(new Date()), -6));
    expect(await weekRow(hankId, lastWeek)).toMatchObject({ streak: 0, filled_minutes: 0 });
    expect((await weekRow(hankId, lastWeek)).finalized_at).toBeTruthy();

    const [run] = (await db.query("SELECT last_ok FROM cron_runs WHERE name = 'finalize_week'")) as { last_ok: boolean }[];
    expect(run.last_ok).toBe(true);

    // 두 번째 호출은 할 게 없다(멱등)
    const again = await finalize().expect(200);
    expect(again.body.note).toContain('주 0 · 기간 0');
    expect(await weekRow(ginaId, W)).toMatchObject({ filled_minutes: 110, streak: 2 });
  });

  it('확정된 주 회고는 저장값: 쓴 시간·기록 안 된 시간·달성률·연속, 카테고리는 대분류로 합침', async () => {
    const r = (await http().get(`/v1/weeks/${W}/review`).set(auth(gina)).expect(200)).body;
    expect(r).toMatchObject({ weekStart: W, weekEnd: addDays(W, 6), finalized: true, firstWeek: false, gapMinutes: 600, usedMinutes: 110, unrecordedMinutes: 490, streak: 2, bestStreak: 2, advice: null });
    const read = r.challenges.find((c: { id: string }) => c.id === ids.read);
    expect(read).toMatchObject({ progress: 120, achievedRate: 0.6667, shortfall: 60, outcome: null, choosable: false }); // 2주 전은 회고를 끝낼 수 없는 주

    // 확정 뒤 기록을 지워도 진행·달성률은 저장값 그대로(막대·넘어온 양이 어긋나지 않게)
    await db.query(`UPDATE records SET deleted_at = now() WHERE member_id = $1 AND ended_at = $2`, [await memberOf(ids.read), kst(addDays(W, 2), '21:00')]);
    const after = (await http().get(`/v1/weeks/${W}/review`).set(auth(gina)).expect(200)).body;
    expect(after.challenges.find((c: { id: string }) => c.id === ids.read)).toMatchObject({ progress: 120, achievedRate: 0.6667 });
    expect(r.challenges.find((c: { id: string }) => c.id === ids.cote)).toMatchObject({ progress: 2, achievedRate: 0.4, shortfall: 3 });
    // 독서(소분류 '소설') → 대분류로. 코테(카테고리 없음) 20분
    expect(r.categories).toEqual([
      { id: ids.top, name: ids.topName, minutes: 120 },
      { id: null, name: '분류 없음', minutes: 20 },
    ]);
    expect(r.yearChallenges).toBeGreaterThanOrEqual(2);
  });

  it('넘어온 양: 지난 기간이 다음 주로 + 확정이면 못 채운 양을 표시만(목표엔 안 더함)', async () => {
    await db.query(`UPDATE member_periods SET outcome = 'carry' WHERE member_id = $1 AND period_start = $2`, [await memberOf(ids.read), W]);
    const next = addDays(W, 7);
    const plan = (await http().get(`/v1/challenges?week=${next}`).set(auth(gina)).expect(200)).body;
    expect(plan.challenges.find((c: { id: string }) => c.id === ids.read).carried).toBe(60);
    expect(plan.challenges.find((c: { id: string }) => c.id === ids.cote).carried).toBeNull(); // 고르지 않음(null) → 표시 없음
  });

  it('이번 주 회고(확정 전): 계산값, 연속은 저장값 + 이번 주. 오늘 화면 연속도 같은 규칙', async () => {
    const sinceMonday = Math.floor((Date.now() - Date.parse(`${cur}T00:00:00+09:00`)) / 60_000);
    const m = Math.min(45, sinceMonday); // 월요일 00시 직후에 돌려도 이번 주 안에서만
    await http().post('/v1/records').set(auth(gina)).send({ clientEventId: randomUUID(), challengeId: ids.read, minutes: m }).expect(201);
    const r = (await http().get('/v1/weeks/current/review').set(auth(gina)).expect(200)).body;
    expect(r).toMatchObject({ weekStart: cur, finalized: false, usedMinutes: m, streak: 1 }); // 지난주 기록 없음 → 1부터 다시
    expect(r.bestStreak).toBe(2); // 최고는 그대로
    const today = (await http().get('/v1/today').set(auth(gina)).expect(200)).body;
    expect(today.streakWeeks).toBe(1);
  });

  it('회고 진입 카드: 일요일 18시 뒤 this, 월요일엔 회고 안 한 지난주 last, 화요일부터는 없음(11-09 #141)', async () => {
    const last = addDays(cur, -7);
    await period(await memberOf(ids.read), last, 180).catch(() => undefined); // 이미 있으면 그대로
    const timetableId = ((await db.query('SELECT id FROM timetables WHERE user_id = $1', [ginaId])) as { id: string }[])[0].id;
    await db.query('INSERT INTO user_weeks (user_id, week_start, timetable_id, gap_minutes) VALUES ($1, $2, $3, 600) ON CONFLICT DO NOTHING', [ginaId, last, timetableId]);
    const records = app.get(RecordsService);
    const monday = new Date(kst(cur, '10:00'));
    const tuesday = new Date(kst(addDays(cur, 1), '10:00'));
    expect((await records.today(me, monday)).reviewPrompt).toEqual({ week: last, kind: 'last' });
    expect((await records.today(me, tuesday)).reviewPrompt).toBeNull(); // 한 주 내내 남지 않음

    // 지난주 회고를 끝내면 월요일에도 사라진다
    await http().post(`/v1/weeks/${last}/review`).set(auth(gina)).send({ choices: [] }).expect(200);
    expect((await records.today(me, monday)).reviewPrompt).toBeNull();
  });

  it('회고 끝내기(일요일): carry 는 같은 목표로 다음 주 행, 안 고른 건 stop — 반복 챌린지는 이어하기에 그대로. 덮어쓰기, 범위·모르는 챌린지 400', async () => {
    const review = app.get(ReviewService);
    const sunday = new Date(kst(addDays(cur, 6), '20:00'));
    const next = addDays(cur, 7);
    const res = await review.submit(me, cur, [{ challengeId: ids.read, outcome: 'carry' }], sunday);
    expect(res.reviewedAt).toBeTruthy();
    expect(res.challenges.find((c) => c.id === ids.read)?.outcome).toBe('carry');
    expect(res.challenges.find((c) => c.id === ids.cote)?.outcome).toBe('stop');
    const rows = (await db.query(
      `SELECT c.name, p.target FROM member_periods p JOIN challenge_members m ON m.id = p.member_id JOIN challenges c ON c.id = m.challenge_id
        WHERE m.user_id = $1 AND p.period_start = $2 ORDER BY c.name`,
      [ginaId, next],
    )) as { name: string; target: number }[];
    expect(rows).toEqual([{ name: '독서', target: 180 }]); // 못 채운 양을 더하지 않는다
    expect((await weekRow(ginaId, cur)).reviewed_at).toBeTruthy();
    // '여기까지'는 못 채운 양만 안 넘긴다 — 코테는 다음 주 이어하기 대기에 그대로
    const plan = (await http().get(`/v1/challenges?week=${next}`).set(auth(gina)).expect(200)).body;
    expect(plan.pending.map((p: { id: string }) => p.id)).toEqual([ids.cote]);

    // 다시 보내면 덮어씀(다음 주 행은 그대로 둔다)
    await review.submit(me, cur, [{ challengeId: ids.read, outcome: 'stop' }], sunday);
    expect((await review.get(me, cur, sunday)).challenges.find((c) => c.id === ids.read)?.outcome).toBe('stop');

    // 일요일 전엔 이번 주를 닫을 수 없다
    const isSunday = new Date(Date.now() + 9 * 3_600_000).getUTCDay() === 0;
    await http().post('/v1/weeks/current/review').set(auth(gina)).send({ choices: [] }).expect(isSunday ? 200 : 400);
    const last = addDays(cur, -7);
    await http().post(`/v1/weeks/${last}/review`).set(auth(gina)).send({ choices: [{ challengeId: ids.jayRun, outcome: 'carry' }] }).expect(400);
    await http().post(`/v1/weeks/${W}/review`).set(auth(gina)).send({ choices: [] }).expect(400);
    await http().post(`/v1/weeks/${last}/review`).set(auth(gina)).send({ choices: [{ challengeId: ids.read, outcome: 'more' }] }).expect(400);
    await http().get(`/v1/weeks/${next}/review`).set(auth(gina)).expect(400); // 아직 안 온 주
  });

  it('마감 지난 주에 늦게 올린 기록: 저장되고 LATE_FOR_FINALIZED(확정 전이어도), 목표 행이 없던 챌린지는 목표 0 행', async () => {
    const records = app.get(RecordsService);
    const last = addDays(cur, -7);
    const wednesday = new Date(kst(addDays(cur, 2), '10:00')); // 지난주 마감(이번 주 월 12:00) 뒤
    const memo = (await http().post('/v1/challenges').set(auth(gina)).send({ name: '메모', measure: 'time', period: 'week', repeats: true, target: 60 }).expect(201)).body.challenge.id as string;
    const res = await records.create(me, { clientEventId: randomUUID(), challengeId: memo, endedAt: kst(addDays(last, 2), '21:00'), minutes: 30 }, wednesday);
    expect(res.warnings).toContainEqual({ code: 'LATE_FOR_FINALIZED', recordIds: [] });
    const [p] = (await db.query('SELECT target FROM member_periods WHERE member_id = $1 AND period_start = $2', [await memberOf(memo), last])) as { target: number }[];
    expect(p.target).toBe(0); // 확정 때 0% 로 남지 않고 '기록만'
    // 마감 전(월 11시)이면 경고 없음
    const monday = new Date(kst(cur, '11:00'));
    const early = await records.create(me, { clientEventId: randomUUID(), challengeId: memo, endedAt: kst(addDays(last, 6), '22:00'), minutes: 10 }, monday);
    expect(early.warnings.filter((w) => w.code === 'LATE_FOR_FINALIZED')).toEqual([]);
  });

  it('첫 주: 기록 없으면 괜찮다는 한 줄, 다 채우면 올려볼까요 — 이번 주 조언은 일요일부터', async () => {
    const review = app.get(ReviewService);
    const jayMe = { id: (await http().get('/v1/me').set(auth(jay)).expect(200)).body.id as string, mealsAsGap: false };
    const sunday = new Date(kst(addDays(cur, 6), '23:50'));
    const saturday = new Date(kst(addDays(cur, 5), '20:00'));
    const r = await review.get(jayMe, cur, sunday);
    expect(r).toMatchObject({ firstWeek: true, streak: 0, advice: '이번 주는 기록이 없었어요. 괜찮아요, 다음 주부터' });
    expect((await review.get(jayMe, cur, saturday)).advice).toBeNull(); // 주중엔 숨김(11-07 #88)
    await http().post('/v1/records').set(auth(jay)).send({ clientEventId: randomUUID(), challengeId: ids.jayRun, qty: 1 }).expect(201);
    const done = await review.get(jayMe, cur, sunday);
    expect(done).toMatchObject({ firstWeek: true, streak: 1, bestStreak: 1, advice: '다 채웠어요. 다음 주엔 조금 올려볼까요?' });
    expect(done.challenges[0]).toMatchObject({ achievedRate: 1, shortfall: 0 });
  });

  it('끝낸 챌린지: archivedOn = 끝낸 날(KST) — 같은 이름 챌린지와 구분(#165 2차)', async () => {
    // KST 밤 11시 반 = UTC 로는 그날 오후 → KST 날짜로 나와야 함
    await db.query('UPDATE challenges SET archived_at = $1 WHERE id = $2', [kst(addDays(W, 3), '23:30'), ids.cote]);
    const r = (await http().get(`/v1/weeks/${W}/review`).set(auth(gina)).expect(200)).body;
    expect(r.challenges.find((c: { id: string }) => c.id === ids.cote)).toMatchObject({ archived: true, archivedOn: addDays(W, 3), choosable: false });
    expect(r.challenges.find((c: { id: string }) => c.id === ids.read)).toMatchObject({ archived: false, archivedOn: null });
  });
});
