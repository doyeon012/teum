import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { kstWeekStart } from './../src/common/kst.js';
import { setupApp } from './../src/setup.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };

// 개인 순위(#124, 화면 30) — 친구 범위 채움률, 숨긴 사람, 쉬는 사람, 그룹 범위 404, 순위에서 응원
describe('GET /v1/rankings · 순위에서 응원', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const t: Record<string, string> = {};
  const uid: Record<string, string> = {};
  const auth = (s: string) => ({ Authorization: `Bearer ${t[s]}` });
  const week = kstWeekStart(new Date());
  let groupId = '';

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
    for (const s of ['jieun', 'minsu', 'me', 'hidden', 'out']) {
      t[s] = (
        await http()
          .post('/v1/auth/google')
          .send({ idToken: `google:rk-${s}` })
          .expect(200)
      ).body.token as string;
      uid[s] = (await http().get('/v1/me').set(auth(s)).expect(200)).body.id as string;
      await http()
        .post('/v1/timetables')
        .set(auth(s))
        .send({ blocks: [SLEEP] })
        .expect(201);
      await http().get('/v1/weeks/current').set(auth(s)).expect(200); // 주 행
      await db.query(`UPDATE users SET nickname = $2 WHERE id = $1`, [uid[s], s]);
    }
    const g = (await http().post('/v1/groups').set(auth('me')).send({ name: '아침반' }).expect(201)).body;
    groupId = g.id;
    for (const s of ['jieun', 'minsu', 'hidden'])
      await http().post(`/v1/invites/${g.inviteCode}/accept`).set(auth(s)).send({}).expect(200);
    await db.query(`UPDATE users SET hide_from_ranking = true WHERE id = $1`, [uid.hidden]);
    // 채운 시간: 지은 600(100%) · 민수 300(50%) · 나 120(20%) · 숨긴 사람 600
    for (const [s, minutes] of [
      ['jieun', 600],
      ['minsu', 300],
      ['me', 120],
      ['hidden', 600],
    ] as const) {
      const ch = (
        await http()
          .post('/v1/challenges')
          .set(auth(s))
          .send({ name: '독서', measure: 'time', period: 'week', repeats: true, target: 600 })
          .expect(201)
      ).body.challenge.id as string;
      const end = new Date(Date.now() - 60_000);
      await http()
        .post('/v1/records')
        .set(auth(s))
        .send({
          clientEventId: randomUUID(),
          challengeId: ch,
          minutes: Math.min(minutes, 120),
          endedAt: end.toISOString(),
        })
        .expect(201);
      if (minutes > 120)
        await db.query(`UPDATE records SET started_at = ended_at - make_interval(mins => $2) WHERE user_id = $1`, [
          uid[s],
          minutes,
        ]);
    }
    // 틈은 시간표에서 계산돼 주 행에 저장됨 — 숫자를 쉽게 보려고 마지막에 600 으로(챌린지·기록이 주 행을 다시 계산해서 여기서)
    await db.query(`UPDATE user_weeks SET gap_minutes = 600 WHERE week_start = $1`, [week]);
  });

  afterAll(async () => {
    await app.close();
  });

  it('친구 범위: 채움률 순, 숨긴 사람·그룹 밖 사람은 안 보임, 내 자리', async () => {
    const r = (await http().get('/v1/rankings').set(auth('me')).expect(200)).body;
    expect(r).toMatchObject({ scope: 'friends', period: 'week', weekStart: week, finalized: false, total: 3 });
    expect(r.items.map((x: { nickname: string; rank: number }) => [x.nickname, x.rank])).toEqual([
      ['jieun', 1],
      ['minsu', 2],
      ['me', 3],
    ]);
    expect(r.me).toMatchObject({ rank: 3, filledMinutes: 120, gapMinutes: 600, resting: false, hidden: false });
    const h = (await http().get('/v1/rankings').set(auth('hidden')).expect(200)).body;
    expect(h.items.some((x: { isMe: boolean }) => x.isMe)).toBe(false); // 숨긴 나는 목록엔 없고
    expect(h.me.rank).toBe(1); // 내 자리는 보임
  });

  it('지난주 대비 순위 변화(#153): 지난주 행이 없으면 null, 확정된 지난주 순위와 비교', async () => {
    const r0 = (await http().get('/v1/rankings').set(auth('me')).expect(200)).body;
    expect(r0.items.every((x: { rankChange: number | null }) => x.rankChange === null)).toBe(true);
    expect(r0.me.rankChange).toBeNull();
    // 지난주(확정): 나 100% · 지은 50% · 민수 0% → 이번 주 지은 1 · 민수 2 · 나 3
    const prev = (await db.query(`SELECT ($1::date - 7)::text AS w`, [week]))[0].w as string;
    for (const [s, filled] of [
      ['me', 600],
      ['jieun', 300],
      ['minsu', 0],
    ] as const)
      await db.query(
        `INSERT INTO user_weeks (user_id, week_start, timetable_id, gap_minutes, filled_minutes, finalized_at)
         SELECT user_id, $2::date, timetable_id, 600, $3, now() FROM user_weeks WHERE user_id = $1 AND week_start = $4`,
        [uid[s], prev, filled, week],
      );
    const r = (await http().get('/v1/rankings').set(auth('me')).expect(200)).body;
    expect(r.items.map((x: { nickname: string; rankChange: number | null }) => [x.nickname, x.rankChange])).toEqual([
      ['jieun', 1],
      ['minsu', 1],
      ['me', -2],
    ]);
    expect(r.me.rankChange).toBe(-2);
    const m = (await http().get('/v1/rankings?period=month').set(auth('me')).expect(200)).body;
    expect(m.me.rankChange).toBeNull(); // 달은 변화 없음
    expect(m.me.lastWeekSoFar).toBeNull(); // 달은 지난주 나 없음
    await db.query(`DELETE FROM user_weeks WHERE week_start = $1`, [prev]);
  });

  it('지난주 나(11-13): 지난주 행이 없으면 null, 같은 시각까지 기록만 셈', async () => {
    expect((await http().get('/v1/rankings').set(auth('me')).expect(200)).body.me.lastWeekSoFar).toBeNull();
    const prev = (await db.query(`SELECT ($1::date - 7)::text AS w`, [week]))[0].w as string;
    await db.query(
      `INSERT INTO user_weeks (user_id, week_start, timetable_id, gap_minutes, filled_minutes, finalized_at)
       SELECT user_id, $2::date, timetable_id, 600, 600, now() FROM user_weeks WHERE user_id = $1 AND week_start = $3`,
      [uid.me, prev, week],
    );
    // 지난주 이 시각 30분 전 ~ 10분 전(20분, 셈) · 10분 뒤 ~ 40분 뒤(안 셈). 확정 저장값 600 은 안 씀
    const member = (await db.query(`SELECT member_id FROM records WHERE user_id = $1 LIMIT 1`, [uid.me]))[0].member_id;
    const cutoff = Date.now() - 7 * 86_400_000;
    for (const [a, b] of [
      [-30, -10],
      [10, 40],
    ])
      await db.query(
        `INSERT INTO records (user_id, member_id, client_event_id, started_at, ended_at, source) VALUES ($1, $2, $3, $4, $5, 'tap')`,
        [uid.me, member, randomUUID(), new Date(cutoff + a * 60_000), new Date(cutoff + b * 60_000)],
      );
    const weekStartMs = Date.parse(`${prev}T00:00:00+09:00`);
    const want = Math.round((cutoff - 10 * 60_000 - Math.max(weekStartMs, cutoff - 30 * 60_000)) / 60_000);
    const r = (await http().get('/v1/rankings').set(auth('me')).expect(200)).body;
    expect(r.me.lastWeekSoFar.filledMinutes).toBe(Math.max(0, want)); // 월요일 0시 직후면 지난주 시작에서 잘림
    expect(r.me.lastWeekSoFar.rate).toBeCloseTo(Math.max(0, want) / 600);
    await db.query(`DELETE FROM records WHERE user_id = $1 AND ended_at < $2`, [
      uid.me,
      new Date(weekStartMs + 7 * 86_400_000),
    ]);
    await db.query(`DELETE FROM user_weeks WHERE week_start = $1`, [prev]);
  });

  it('쉬는 사람은 빠짐, 그룹 범위는 내 그룹만', async () => {
    await db.query(`UPDATE user_weeks SET is_rest = true WHERE user_id = $1 AND week_start = $2`, [uid.minsu, week]);
    const r = (await http().get(`/v1/rankings?scope=group&groupId=${groupId}`).set(auth('me')).expect(200)).body;
    expect(r.items.map((x: { nickname: string }) => x.nickname)).toEqual(['jieun', 'me']);
    expect(r.unranked.map((x: { nickname: string }) => x.nickname)).toEqual(['minsu']); // 쉬는 사람은 '—' 줄로(11-17 #165)
    await http().get(`/v1/rankings?scope=group&groupId=${groupId}`).set(auth('out')).expect(404);
    await http().get('/v1/rankings?scope=group').set(auth('me')).expect(400);
    const m = (await http().get('/v1/rankings?period=month').set(auth('me')).expect(200)).body;
    expect(m.period).toBe('month');
  });

  it('순위에서 사람에게 응원 — 같은 그룹만, 하루 한 번, 받은 사람 그룹 카드에 "순위에서"', async () => {
    const send = (from: string, to: string) =>
      http().post('/v1/cheers').set(auth(from)).send({ toUserId: uid[to], emoji: '🔥' });
    expect((await send('me', 'jieun').expect(200)).body).toMatchObject({ emoji: '🔥', sent: true });
    expect((await send('me', 'jieun').expect(200)).body.sent).toBe(false);
    await send('out', 'jieun').expect(404);
    await send('me', 'me').expect(400);
    await http().post('/v1/cheers').set(auth('me')).send({ emoji: '🔥' }).expect(400);
    const groups = (await http().get('/v1/groups').set(auth('jieun')).expect(200)).body.groups;
    expect(groups[0].cheers[0]).toMatchObject({ emoji: '🔥', fromNickname: 'me', challengeName: '순위에서' });
  });
});
