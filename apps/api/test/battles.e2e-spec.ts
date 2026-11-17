import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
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

// 팀 대결 초대·수락(#42) — 끝 기준: 두 그룹이 다음 주 대결로 묶인다.
describe('팀 대결 초대 · 수락 · 그만두기', () => {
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
  const t: Record<string, string> = {};
  const g: Record<string, string> = {};
  const nextMonday = addDays(kstWeekStart(new Date()), 7);
  const battleOf = async (who: string, groupId: string) =>
    (await http().get(`/v1/groups/${groupId}/battle`).set(auth(t[who])).expect(200)).body.battle;
  const groupWith = async (owner: string, member: string | null, name: string) => {
    const made = (await http().post('/v1/groups').set(auth(t[owner])).send({ name }).expect(201)).body;
    if (member) await http().post(`/v1/invites/${made.inviteCode}/accept`).set(auth(t[member])).send({}).expect(200);
    return made.id as string;
  };
  // 주 그룹 챌린지 — 평균 대결은 이게 있어야(11-17 #165 NO_GROUP_CHALLENGE)
  const cid = async (owner: string, groupId: string, name: string) =>
    (
      await http()
        .post('/v1/challenges')
        .set(auth(t[owner]))
        .send({ name, measure: 'time', period: 'week', repeats: true, target: 60, scope: 'group', groupId })
        .expect(201)
    ).body.challenge.id as string;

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
    for (const s of ['oa', 'ma', 'ob', 'mb', 'oc', 'x']) t[s] = await tokenOf(`bt-${s}`);
    g.a = await groupWith('oa', 'ma', '아침반');
    g.b = await groupWith('ob', 'mb', '저녁반');
    g.c = await groupWith('oc', null, '혼자반');
  });

  afterAll(async () => {
    await app.close();
  });

  it('주인만, 2명 이상, 살아 있는 대결 하나만 — 초대 코드 12자', async () => {
    await http().post(`/v1/groups/${g.a}/battles`).set(auth(t.ma)).send({ mode: 'avg' }).expect(403);
    await http().post(`/v1/groups/${g.a}/battles`).set(auth(t.x)).send({ mode: 'avg' }).expect(404);
    expect(
      (await http().post(`/v1/groups/${g.c}/battles`).set(auth(t.oc)).send({ mode: 'avg' }).expect(409)).body.error
        .code,
    ).toBe('GROUP_TOO_SMALL');
    await http().post(`/v1/groups/${g.a}/battles`).set(auth(t.oa)).send({ mode: 'challenge' }).expect(400); // 챌린지 없이
    expect(
      (await http().post(`/v1/groups/${g.a}/battles`).set(auth(t.oa)).send({ mode: 'avg' }).expect(409)).body.error
        .code,
    ).toBe('NO_GROUP_CHALLENGE'); // 주 그룹 챌린지 없으면 평균 대결은 매주 비김 — 막음
    g.ca = await cid('oa', g.a, '같이 걷기');
    const b = (await http().post(`/v1/groups/${g.a}/battles`).set(auth(t.oa)).send({ mode: 'avg' }).expect(201)).body;
    expect(b).toMatchObject({ status: 'invited', mode: 'avg', weekStart: null, opponent: null, canStop: true });
    expect(b.inviteCode).toMatch(/^[A-Z2-7]{12}$/);
    expect(
      (await http().post(`/v1/groups/${g.a}/battles`).set(auth(t.oa)).send({ mode: 'avg' }).expect(409)).body.error
        .code,
    ).toBe('BATTLE_ACTIVE');
    expect((await battleOf('ma', g.a)).inviteCode).toBe(b.inviteCode); // 멤버도 링크는 봄(그만두기는 못 함)
    expect((await battleOf('ma', g.a)).canStop).toBe(false);
    g.code = b.inviteCode;
  });

  it('미리보기 — 내가 주인인 그룹과 수락 가능 여부, 수락하면 다음 주 월요일부터 묶임', async () => {
    const p0 = (await http().get(`/v1/battles/invite/${g.code}`).set(auth(t.ob)).expect(200)).body;
    expect(p0.myGroups[0].blocked).toBe('그룹 챌린지 없음');
    expect(
      (await http().post(`/v1/battles/invite/${g.code}/accept`).set(auth(t.ob)).send({ groupId: g.b }).expect(409)).body
        .error.code,
    ).toBe('NO_GROUP_CHALLENGE');
    g.cb = await cid('ob', g.b, '같이 읽기');
    const p = (await http().get(`/v1/battles/invite/${g.code}`).set(auth(t.ob)).expect(200)).body;
    expect(p).toMatchObject({ groupName: '아침반', memberCount: 2, mode: 'avg', challengeName: null });
    expect(p.myGroups).toEqual([
      { id: g.b, name: '저녁반', memberCount: 2, blocked: null, challenges: [{ id: g.cb, name: '같이 읽기' }] },
    ]);
    expect(
      (await http().get(`/v1/battles/invite/${g.code}`).set(auth(t.oa)).expect(200)).body.myGroups[0].blocked,
    ).toBe('초대한 그룹');
    expect(
      (await http().get(`/v1/battles/invite/${g.code}`).set(auth(t.oc)).expect(200)).body.myGroups[0].blocked,
    ).toBe('멤버가 2명 이상이어야 함');

    await http().post(`/v1/battles/invite/${g.code}/accept`).set(auth(t.mb)).send({ groupId: g.b }).expect(403); // 멤버는 못 수락
    await http().post(`/v1/battles/invite/${g.code}/accept`).set(auth(t.oa)).send({ groupId: g.a }).expect(400); // 같은 그룹
    const accepted = (
      await http().post(`/v1/battles/invite/${g.code}/accept`).set(auth(t.ob)).send({ groupId: g.b }).expect(200)
    ).body;
    expect(accepted).toMatchObject({
      status: 'accepted',
      weekStart: nextMonday,
      opponent: { name: '아침반', memberCount: 2 },
      inviteCode: null,
    });
    expect(await battleOf('oa', g.a)).toMatchObject({
      status: 'accepted',
      weekStart: nextMonday,
      opponent: { name: '저녁반', memberCount: 2 },
    });
    await http().get(`/v1/battles/invite/${g.code}`).set(auth(t.ob)).expect(404); // 한 번만
    await http().get(`/v1/groups/${g.a}/battle`).set(auth(t.x)).expect(404); // 그룹 밖
    g.battle = accepted.id;
  });

  it('그만두기 — 양쪽 주인 누구나(멤버 403), 이번 주까지로 보이고 새 대결을 열 수 있음', async () => {
    await http().post(`/v1/battles/${g.battle}/stop`).set(auth(t.ma)).expect(403);
    await http().post(`/v1/battles/${g.battle}/stop`).set(auth(t.x)).expect(404);
    await http().post(`/v1/battles/${g.battle}/stop`).set(auth(t.ob)).expect(204);
    await http().post(`/v1/battles/${g.battle}/stop`).set(auth(t.oa)).expect(204); // 멱등
    expect(await battleOf('oa', g.a)).toMatchObject({ stopped: true, canStop: false });
    await http().post(`/v1/groups/${g.a}/battles`).set(auth(t.oa)).send({ mode: 'avg' }).expect(201);
  });

  it('챌린지 모드 — 양쪽 다 자기 그룹 챌린지를 하나씩, 이름이 보임', async () => {
    const live = await battleOf('oa', g.a);
    await http().post(`/v1/battles/${live.id}/stop`).set(auth(t.oa)).expect(204); // 위에서 연 평균 초대 닫기
    const ca = g.ca;
    const cb = g.cb;
    // 저녁반은 위 대결을 그만뒀지만 그 주(다음 주)가 아직이라 '이번 주까지'로 보일 뿐 — 살아 있지 않아 새 대결 가능
    await http()
      .post(`/v1/groups/${g.a}/battles`)
      .set(auth(t.oa))
      .send({ mode: 'challenge', challengeId: cb })
      .expect(404); // 남의 그룹 챌린지
    const code = (
      await http()
        .post(`/v1/groups/${g.a}/battles`)
        .set(auth(t.oa))
        .send({ mode: 'challenge', challengeId: ca })
        .expect(201)
    ).body.inviteCode;
    const p = (await http().get(`/v1/battles/invite/${code}`).set(auth(t.ob)).expect(200)).body;
    expect(p).toMatchObject({ mode: 'challenge', challengeName: '같이 걷기' });
    expect(p.myGroups[0].challenges).toEqual([{ id: cb, name: '같이 읽기' }]);
    await http().post(`/v1/battles/invite/${code}/accept`).set(auth(t.ob)).send({ groupId: g.b }).expect(400); // 챌린지 없이
    await http()
      .post(`/v1/battles/invite/${code}/accept`)
      .set(auth(t.ob))
      .send({ groupId: g.b, challengeId: ca })
      .expect(404); // 상대 챌린지
    const r = (
      await http()
        .post(`/v1/battles/invite/${code}/accept`)
        .set(auth(t.ob))
        .send({ groupId: g.b, challengeId: cb })
        .expect(200)
    ).body;
    expect(r).toMatchObject({ mode: 'challenge', myChallengeName: '같이 읽기', theirChallengeName: '같이 걷기' });
  });

  it('한쪽 그룹이 닫히면 남은 그룹은 새 대결을 열 수 있다', async () => {
    const solo = await groupWith('x', 'oc', '둘반');
    await cid('x', solo, '둘반 챌린지');
    const code = (await http().post(`/v1/groups/${solo}/battles`).set(auth(t.x)).send({ mode: 'avg' }).expect(201)).body
      .inviteCode as string;
    await http().delete(`/v1/groups/${solo}/members/me`).set(auth(t.oc)).expect(204);
    await http().delete(`/v1/groups/${solo}/members/me`).set(auth(t.x)).expect(204); // 마지막 사람 → 닫힘
    await http().get(`/v1/battles/invite/${code}`).set(auth(t.ob)).expect(404);
  });

  it('초대한 뒤 그쪽이 1명으로 줄면 수락 409 — 1인 팀 대결이 안 생김(#124)', async () => {
    t.od = await tokenOf('bt-od');
    t.md = await tokenOf('bt-md');
    t.oe = await tokenOf('bt-oe');
    t.me2 = await tokenOf('bt-me2');
    const d = await groupWith('od', 'md', '줄어든반');
    const e = await groupWith('oe', 'me2', '받는반');
    await cid('od', d, '줄어든반 챌린지');
    const code = (await http().post(`/v1/groups/${d}/battles`).set(auth(t.od)).send({ mode: 'avg' }).expect(201)).body
      .inviteCode as string;
    await http().delete(`/v1/groups/${d}/members/me`).set(auth(t.md)).expect(204); // 초대한 쪽이 1명
    const r = await http().post(`/v1/battles/invite/${code}/accept`).set(auth(t.oe)).send({ groupId: e }).expect(409);
    expect(r.body.error.code).toBe('GROUP_TOO_SMALL');
    expect((await battleOf('od', d)).status).toBe('invited'); // 초대는 그대로 — 다시 2명이 되면 받을 수 있음
  });
});
