import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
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

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '비밀 잠' };
const MEETING = { weekday: 0, startMin: 540, endMin: 600, kind: 'fixed', label: '비밀 회의' };

// 그룹 진행률·평균(#39)과 공개 범위 — 끝 기준: 그룹 멤버에게 내 시간표·다른 챌린지·기록 시각이 절대 안 보인다.
describe('그룹 진행률 · 공개 범위', () => {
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
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const monday = kstWeekStart(new Date());
  let owner: string;
  let mate: string;
  let groupId: string;
  let challengeId: string;
  let ownerRecordId: string;
  // 이번 주 월요일 01:00 KST 부터 n분 — 지금 시각과 상관없이 이번 주 안(주 경계 흔들림 없게)
  const recordAt = async (sub: string, minutes: number, clientEventId: string) => {
    const [{ id: memberId, user_id }] = await db.query(
      `SELECT cm.id, cm.user_id FROM challenge_members cm JOIN users u ON u.id = cm.user_id WHERE cm.challenge_id = $1 AND u.google_sub = $2`,
      [challengeId, sub],
    );
    const start = `${monday}T01:00:00+09:00`;
    const [{ id }] = await db.query(
      `INSERT INTO records (user_id, member_id, client_event_id, started_at, ended_at, source) VALUES ($1, $2, $3, $4::timestamptz, $4::timestamptz + ($5 || ' minutes')::interval, 'tap') RETURNING id`,
      [user_id, memberId, clientEventId, start, String(minutes)],
    );
    return id as string;
  };
  const groupView = async (t: string) => (await http().get('/v1/groups').set(auth(t)).expect(200)).body;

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
    owner = await tokenOf('pg-owner');
    mate = await tokenOf('pg-mate');
    await db.query(`UPDATE users SET nickname = '하늘' WHERE google_sub = 'pg-owner'`);
    await db.query(`UPDATE users SET nickname = '가람' WHERE google_sub = 'pg-mate'`);
    await http()
      .post('/v1/timetables')
      .set(auth(owner))
      .send({ blocks: [SLEEP, MEETING] })
      .expect(201);
    const g = (await http().post('/v1/groups').set(auth(owner)).send({ name: '아침반' }).expect(201)).body;
    groupId = g.id;
    await http().post(`/v1/invites/${g.inviteCode}/accept`).set(auth(mate)).send({}).expect(200);
    challengeId = (
      await http()
        .post('/v1/challenges')
        .set(auth(owner))
        .send({
          name: '같이 걷기',
          measure: 'time',
          period: 'week',
          repeats: true,
          target: 60,
          scope: 'group',
          groupId,
        })
        .expect(201)
    ).body.challenge.id;
    await http().post(`/v1/challenges/${challengeId}/members`).set(auth(mate)).send({ target: 30 }).expect(201);
    // 그룹 밖에 둔 내 것들 — 멤버에게 보이면 안 됨
    await http()
      .post('/v1/challenges')
      .set(auth(owner))
      .send({ name: '비밀 독서', measure: 'time', period: 'week', repeats: true, target: 120 })
      .expect(201);
    ownerRecordId = await recordAt('pg-owner', 30, '11111111-1111-4111-8111-111111111111'); // 30/60
    await recordAt('pg-mate', 45, '22222222-2222-4222-8222-222222222222'); // 45/30 → 100% 에서 멈춤
  });

  afterAll(async () => {
    await app.close();
  });

  it('멤버마다 이번 기간 달성률(이름순, 100%에서 멈춤)과 평균', async () => {
    const body = await groupView(mate);
    const ch = body.groups[0].challenges.find((c: { id: string }) => c.id === challengeId);
    // 나가는 칸 그대로 — memberId 는 응원 대상(#40) 불투명 id 라 값만 빼고 비교
    expect(
      ch.members.map(({ memberId, ...m }: { memberId: string }) => (expect(memberId).toMatch(/^[0-9a-f-]{36}$/), m)),
    ).toEqual([
      { nickname: '가람', isMe: true, state: 'ok', rate: 1, cheeredToday: [] },
      { nickname: '하늘', isMe: false, state: 'ok', rate: 0.5, cheeredToday: [] },
    ]);
    expect(ch.average).toBe(0.75);
  });

  it('공개 범위: 멤버가 받는 응답에 내 시간표·그룹 밖 챌린지·기록 시각·목표 숫자가 없다', async () => {
    const text = JSON.stringify(await groupView(mate));
    const startIso = new Date(`${monday}T01:00:00+09:00`).toISOString(); // 기록 시작 시각(server_now 는 오늘 날짜라 날짜 글자로는 못 봄)
    for (const secret of [
      '비밀 회의',
      '비밀 잠',
      '비밀 독서',
      ownerRecordId,
      startIso,
      '"target"',
      'startedAt',
      'endedAt',
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it('공개 범위: 멤버는 남의 시간표·기록을 직접 볼 수도 고칠 수도 없다', async () => {
    expect((await http().get('/v1/timetables').set(auth(mate)).expect(200)).body.timetables).toEqual([]); // 내 것만(없음)
    const recs = (await http().get(`/v1/records?week=${monday}`).set(auth(mate)).expect(200)).body;
    expect(JSON.stringify(recs)).not.toContain(ownerRecordId);
    await http().patch(`/v1/records/${ownerRecordId}`).set(auth(mate)).send({ baseRev: 0, minutes: 1 }).expect(404);
    await http().delete(`/v1/records/${ownerRecordId}`).set(auth(mate)).expect(204); // 멱등 204 — 남의 것은 아무 일 없음
    const [{ deleted_at }] = await db.query('SELECT deleted_at FROM records WHERE id = $1', [ownerRecordId]);
    expect(deleted_at).toBeNull();
  });

  it('횟수+최소: 월 00:00 정각에 끝난 기록도 이번 주, 1회 최소보다 짧은 것·지운 것은 안 셈', async () => {
    const id = (
      await http()
        .post('/v1/challenges')
        .set(auth(owner))
        .send({
          name: '같이 운동',
          measure: 'count_min',
          period: 'week',
          repeats: true,
          target: 2,
          minSessionMinutes: 20,
          scope: 'group',
          groupId,
        })
        .expect(201)
    ).body.challenge.id as string;
    const [{ id: memberId, user_id }] = await db.query(
      `SELECT cm.id, cm.user_id FROM challenge_members cm JOIN users u ON u.id = cm.user_id WHERE cm.challenge_id = $1 AND u.google_sub = 'pg-owner'`,
      [id],
    );
    const ins = (start: string, minutes: number, deleted = false) =>
      db.query(
        `INSERT INTO records (user_id, member_id, client_event_id, started_at, ended_at, source, deleted_at)
         VALUES ($1, $2, gen_random_uuid(), $3::timestamptz, $3::timestamptz + ($4 || ' minutes')::interval, 'tap', $5)`,
        [user_id, memberId, start, String(minutes), deleted ? new Date() : null],
      );
    const mondayStart = new Date(`${monday}T00:00:00+09:00`);
    await ins(new Date(mondayStart.getTime() - 30 * 60_000).toISOString(), 30); // 일 23:30 ~ 월 00:00 정각 → 이번 주 1회
    await ins(`${monday}T02:00:00+09:00`, 10); // 1회 최소 20분보다 짧음 → 안 셈
    await ins(`${monday}T03:00:00+09:00`, 30, true); // 지운 기록 → 안 셈
    const ch = (await groupView(owner)).groups[0].challenges.find((c: { id: string }) => c.id === id);
    expect(ch.members.map(({ memberId: _id, ...m }: { memberId: string }) => m)).toEqual([
      { nickname: '하늘', isMe: true, state: 'ok', rate: 0.5, cheeredToday: [] },
    ]);
  });

  it('목표 전 멤버는 noTarget, 숫자 있는 사람이 1명이면 평균 숨김, 그룹을 나간 사람은 안 보임', async () => {
    await db.query(
      `DELETE FROM member_periods WHERE member_id = (SELECT cm.id FROM challenge_members cm JOIN users u ON u.id = cm.user_id WHERE cm.challenge_id = $1 AND u.google_sub = 'pg-mate')`,
      [challengeId],
    );
    let ch = (await groupView(owner)).groups[0].challenges.find((c: { id: string }) => c.id === challengeId);
    expect(ch.members.map((m: { state: string }) => m.state)).toEqual(['noTarget', 'ok']);
    expect(ch.average).toBeNull();
    await db.query(
      `UPDATE group_members SET left_at = now() WHERE group_id = $1 AND user_id = (SELECT id FROM users WHERE google_sub = 'pg-mate')`,
      [groupId],
    );
    ch = (await groupView(owner)).groups[0].challenges.find((c: { id: string }) => c.id === challengeId);
    expect(ch.members.map((m: { nickname: string }) => m.nickname)).toEqual(['하늘']);
  });
});
