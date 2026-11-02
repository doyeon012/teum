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

const BASE = { name: '같이 독서', measure: 'time', period: 'week', repeats: true, target: 120 };

// 그룹 챌린지 — 만들기·참여·참여 기준 목록·목표(#38). 그룹 API 는 PR A 뒤쪽이라 그룹 행은 SQL 로 넣는다. 로그인은 파일당 10회 아래로.
describe('그룹 챌린지', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const tokenOf = async (sub: string) => (await http().post('/v1/auth/google').send({ idToken: `google:${sub}` }).expect(200)).body.token as string;
  const idOf = async (sub: string) => ((await db.query('SELECT id FROM users WHERE google_sub = $1', [sub])) as { id: string }[])[0].id;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const create = (t: string, body: object) => http().post('/v1/challenges').set(auth(t)).send(body);
  const join = (t: string, id: string, body: object) => http().post(`/v1/challenges/${id}/members`).set(auth(t)).send(body);
  const week = (t: string) => http().get('/v1/challenges').set(auth(t));
  const monday = kstWeekStart(new Date());
  let owner: string; // 그룹 주인 · 챌린지 만든 사람
  let mate: string; // 같은 그룹 멤버
  let stranger: string; // 그룹 밖
  let groupId: string;
  let otherGroupId: string; // mate 만 있는 그룹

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
    owner = await tokenOf('g-owner');
    mate = await tokenOf('g-mate');
    stranger = await tokenOf('g-stranger');
    const [ownerId, mateId] = [await idOf('g-owner'), await idOf('g-mate')];
    groupId = ((await db.query(`INSERT INTO groups (owner_id, name, invite_code) VALUES ($1, '아침반', 'AAAAAAAAAA') RETURNING id`, [ownerId])) as { id: string }[])[0].id;
    otherGroupId = ((await db.query(`INSERT INTO groups (owner_id, name, invite_code) VALUES ($1, '저녁반', 'BBBBBBBBBB') RETURNING id`, [mateId])) as { id: string }[])[0].id;
    await db.query('INSERT INTO group_members (group_id, user_id) VALUES ($1, $2), ($1, $3), ($4, $3)', [groupId, ownerId, mateId, otherGroupId]);
  });

  afterAll(async () => {
    await app.close();
  });

  it('scope·groupId 짝이 안 맞으면 400, 내가 멤버가 아닌 그룹이면 404', async () => {
    await create(owner, { ...BASE, scope: 'group' }).expect(400);
    await create(owner, { ...BASE, groupId }).expect(400); // scope 기본 solo
    await create(owner, { ...BASE, scope: 'solo', groupId }).expect(400);
    await create(owner, { ...BASE, scope: 'group', groupId: otherGroupId }).expect(404);
    await create(stranger, { ...BASE, scope: 'group', groupId }).expect(404);
  });

  it('그룹 챌린지를 만들면 scope·groupId 가 붙고, 혼자 챌린지는 solo·null', async () => {
    const g = await create(owner, { ...BASE, scope: 'group', groupId }).expect(201);
    expect(g.body.challenge).toMatchObject({ scope: 'group', groupId });
    const solo = await create(owner, { ...BASE, name: '혼자 독서' }).expect(201);
    expect(solo.body.challenge).toMatchObject({ scope: 'solo', groupId: null });
  });

  it('같은 그룹 멤버는 참여(201) — 목표는 각자, 두 번째는 200 이고 아무것도 안 바꿈', async () => {
    const g = await create(owner, { ...BASE, name: '참여용', scope: 'group', groupId }).expect(201);
    const id = g.body.challenge.id as string;
    const first = await join(mate, id, { target: 60 }).expect(201);
    expect(first.body.challenge.myPeriod).toMatchObject({ periodStart: monday, target: 60 });
    const again = await join(mate, id, { target: 999 }).expect(200);
    expect(again.body.challenge.myPeriod.target).toBe(60);
    // 만든 사람 목표는 그대로
    const ownerCard = (await week(owner).expect(200)).body.challenges.find((c: { id: string }) => c.id === id);
    expect(ownerCard.myPeriod.target).toBe(120);
    // 만든 사람이 참여를 불러도 이미 참여 — 200
    await join(owner, id, { target: 1 }).expect(200);
  });

  it('그룹 밖·혼자 챌린지·끝낸 챌린지는 참여 404, 측정에 안 맞는 목표는 400', async () => {
    const g = await create(owner, { ...BASE, name: '막힘', scope: 'group', groupId }).expect(201);
    const id = g.body.challenge.id as string;
    const out = await join(stranger, id, { target: 60 }).expect(404);
    // 그룹 밖이면 목표가 틀려도 400 이 아니라 같은 404 — 남의 챌린지가 있는지·측정이 뭔지 알리지 않게(리뷰 11-02)
    const bad = await join(stranger, id, { target: 60, minSessionMinutes: 10 }).expect(404);
    const none = await join(stranger, '00000000-0000-4000-8000-000000000000', { target: 60 }).expect(404);
    expect(new Set([out.body.error.message, bad.body.error.message, none.body.error.message]).size).toBe(1);
    await join(mate, id, { target: 60, minSessionMinutes: 10 }).expect(400); // time 은 1회 최소 없음
    const solo = await create(owner, { ...BASE, name: '혼자만' }).expect(201);
    await join(mate, solo.body.challenge.id, { target: 60 }).expect(404);
    await http().delete(`/v1/challenges/${id}`).set(auth(owner)).expect(204);
    await join(mate, id, { target: 60 }).expect(404);
  });

  it('정하기 목록은 참여 기준 — 남이 만든 그룹 챌린지도 내 카드(그룹 이름 포함), 참여 안 한 건 안 보임', async () => {
    const joinedC = await create(owner, { ...BASE, name: '보임', scope: 'group', groupId }).expect(201);
    const notJoined = await create(owner, { ...BASE, name: '안 보임', scope: 'group', groupId }).expect(201);
    await join(mate, joinedC.body.challenge.id, { target: 30 }).expect(201);
    const cards = (await week(mate).expect(200)).body.challenges as { id: string; groupName: string | null; scope: string }[];
    const ids = cards.map((c) => c.id);
    expect(ids).toContain(joinedC.body.challenge.id);
    expect(ids).not.toContain(notJoined.body.challenge.id);
    expect(cards.find((c) => c.id === joinedC.body.challenge.id)).toMatchObject({ scope: 'group', groupName: '아침반', isOwner: false });
    expect(joinedC.body.challenge.isOwner).toBe(true); // 만든 사람
    const ownerSolo = ((await week(owner).expect(200)).body.challenges as { scope: string; groupName: string | null }[]).find((c) => c.scope === 'solo');
    expect(ownerSolo?.groupName).toBeNull();
  });

  it('참여한 멤버는 자기 목표를 고치지만 이름·끝내기는 만든 사람만(404)', async () => {
    const g = await create(owner, { ...BASE, name: '목표', scope: 'group', groupId }).expect(201);
    const id = g.body.challenge.id as string;
    await http().put(`/v1/challenges/${id}/periods/${monday}/target`).set(auth(mate)).send({ target: 45 }).expect(404); // 참여 전
    await join(mate, id, { target: 30 }).expect(201);
    const res = await http().put(`/v1/challenges/${id}/periods/${monday}/target`).set(auth(mate)).send({ target: 45 }).expect(200);
    expect(res.body.challenge.myPeriod.target).toBe(45);
    await http().patch(`/v1/challenges/${id}`).set(auth(mate)).send({ name: '바꿈' }).expect(404);
    await http().delete(`/v1/challenges/${id}`).set(auth(mate)).expect(204); // 멱등 204 — 남의 것은 아무 일도 안 일어남
    const still = (await week(owner).expect(200)).body.challenges.find((c: { id: string }) => c.id === id);
    expect(still).toBeDefined();
  });

  it('참여한 멤버는 남이 만든 그룹 챌린지에 기록·고치기·타이머를 쓴다. 참여 전·참여를 나간 뒤엔 404', async () => {
    const g = await create(owner, { ...BASE, name: '기록', scope: 'group', groupId }).expect(201);
    const id = g.body.challenge.id as string;
    const record = (body: object) => http().post('/v1/records').set(auth(mate)).send({ clientEventId: randomUUID(), challengeId: id, ...body });
    await record({ minutes: 20 }).expect(404); // 참여 전
    await join(mate, id, { target: 60 }).expect(201);
    const r = await record({ minutes: 20 }).expect(201);
    await http().patch(`/v1/records/${r.body.record.id}`).set(auth(mate)).send({ baseRev: 0, minutes: 25 }).expect(200);
    const t = await http().post('/v1/timer').set(auth(mate)).send({ clientEventId: randomUUID(), challengeId: id }).expect(201);
    await http().post('/v1/timer/stop').set(auth(mate)).send({ recordId: t.body.timer.id }).expect(200);
    // 기록은 mate 의 참여 행에 붙는다(만든 사람 것 아님)
    const owners = (await db.query(
      'SELECT DISTINCT m.user_id FROM records r JOIN challenge_members m ON m.id = r.member_id WHERE m.challenge_id = $1',
      [id],
    )) as { user_id: string }[];
    expect(owners.map((o) => o.user_id)).toEqual([await idOf('g-mate')]);
    // 챌린지 참여를 나가면(#41 left_at) 새 기록·고치기·타이머 404
    await db.query('UPDATE challenge_members SET left_at = now() WHERE challenge_id = $1 AND user_id = $2', [id, await idOf('g-mate')]);
    await record({ minutes: 5 }).expect(404);
    await http().patch(`/v1/records/${r.body.record.id}`).set(auth(mate)).send({ baseRev: 1, minutes: 30 }).expect(404);
    await http().post('/v1/timer').set(auth(mate)).send({ clientEventId: randomUUID(), challengeId: id }).expect(404);
    // 다시 참여하면 같은 참여 행이 되살아나 다시 쓸 수 있다. 같은 주 안이면 보낸 목표로 바뀜(조용히 버리지 않음)
    const back = await join(mate, id, { target: 90 }).expect(201);
    expect(back.body.challenge.myPeriod.target).toBe(90);
    await record({ minutes: 5 }).expect(201);
  });

  it('그룹을 나간 멤버는 그 그룹 챌린지를 새로 만들거나 참여할 수 없다(404)', async () => {
    const g = await create(owner, { ...BASE, name: '나간 뒤', scope: 'group', groupId }).expect(201);
    const mateId = await idOf('g-mate');
    await db.query('UPDATE group_members SET left_at = now() WHERE group_id = $1 AND user_id = $2', [groupId, mateId]);
    try {
      await join(mate, g.body.challenge.id, { target: 30 }).expect(404);
      await create(mate, { ...BASE, scope: 'group', groupId }).expect(404);
    } finally {
      await db.query('UPDATE group_members SET left_at = NULL WHERE group_id = $1 AND user_id = $2', [groupId, mateId]);
    }
  });
});
