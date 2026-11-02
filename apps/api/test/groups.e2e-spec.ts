import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { setupApp } from './../src/setup.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

const CODE = /^[A-Z2-7]{10}$/;
const CH = { name: '같이 걷기', measure: 'count', period: 'week', repeats: true, target: 3 };

// 그룹 만들기·목록·초대 링크·미리보기·수락(#38). 로그인은 파일당 10회 아래로 — 정원 채우기는 SQL 로 사람을 넣는다.
describe('/v1/groups · /v1/invites', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const tokenOf = async (sub: string) => (await http().post('/v1/auth/google').send({ idToken: `google:${sub}` }).expect(200)).body.token as string;
  const idOf = async (sub: string) => ((await db.query('SELECT id FROM users WHERE google_sub = $1', [sub])) as { id: string }[])[0].id;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const makeGroup = (t: string, name: string) => http().post('/v1/groups').set(auth(t)).send({ name });
  const accept = (t: string, code: string, body: object = {}) => http().post(`/v1/invites/${code}/accept`).set(auth(t)).send(body);
  const preview = (code: string, c?: string) => http().get(`/v1/invites/${code}${c ? `?c=${c}` : ''}`);
  let owner: string;
  let mate: string;
  let stranger: string;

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
    owner = await tokenOf('gr-owner');
    mate = await tokenOf('gr-mate');
    stranger = await tokenOf('gr-stranger');
    await db.query(`UPDATE users SET nickname = '주인장' WHERE google_sub = 'gr-owner'`);
  });

  afterAll(async () => {
    await app.close();
  });

  it('만들면 나 혼자 주인 멤버 + 초대 코드. 이름은 1~20자', async () => {
    const res = await makeGroup(owner, '  아침반  ').expect(201);
    expect(res.body).toMatchObject({ name: '아침반', isOwner: true, members: [{ nickname: '주인장', isOwner: true, isMe: true }], challenges: [] });
    expect(res.body.inviteCode).toMatch(CODE);
    await makeGroup(owner, '').expect(400);
    await makeGroup(owner, 'ㄱ'.repeat(21)).expect(400);
    await http().post('/v1/groups').send({ name: '로그인 없음' }).expect(401);
  });

  it('목록은 내가 지금 멤버인 그룹만', async () => {
    await makeGroup(stranger, '남의 그룹').expect(201);
    const mine = (await http().get('/v1/groups').set(auth(owner)).expect(200)).body.groups as { name: string }[];
    expect(mine.map((g) => g.name)).not.toContain('남의 그룹');
  });

  it('미리보기는 로그인 없이 — 초대한 사람·그룹·인원, c 는 그 그룹 챌린지일 때만. 모양이 틀린·없는 코드는 404', async () => {
    const g = (await makeGroup(owner, '미리보기')).body;
    const other = (await makeGroup(stranger, '다른 그룹')).body;
    const mineC = (await http().post('/v1/challenges').set(auth(owner)).send({ ...CH, scope: 'group', groupId: g.id }).expect(201)).body.challenge.id;
    const otherC = (await http().post('/v1/challenges').set(auth(stranger)).send({ ...CH, scope: 'group', groupId: other.id }).expect(201)).body.challenge.id;
    const p = await preview(g.inviteCode).expect(200);
    expect(p.body).toMatchObject({ groupName: '미리보기', inviterNickname: '주인장', memberCount: 1, full: false, challenge: null });
    expect((await preview(g.inviteCode, mineC).expect(200)).body.challenge).toEqual({ id: mineC, name: '같이 걷기' });
    expect((await preview(g.inviteCode, otherC).expect(200)).body.challenge).toBeNull(); // 남의 그룹 챌린지 이름을 캐내지 못함
    expect((await preview(g.inviteCode, 'not-a-uuid').expect(200)).body.challenge).toBeNull();
    expect((await preview(g.inviteCode, '-'.repeat(36)).expect(200)).body.challenge).toBeNull(); // uuid 모양만 흉내 낸 값도 500 아님
    expect((await preview(g.inviteCode, 'f'.repeat(36)).expect(200)).body.challenge).toBeNull();
    await preview(g.inviteCode.toLowerCase()).expect(200);
    await preview('AAAAAAAAAA').expect(404);
    await preview('short').expect(404);
  });

  it('수락: 멤버가 되고 두 번 해도 그대로(멱등). 챌린지와 같이 수락하면 내 목표로 참여', async () => {
    const g = (await makeGroup(owner, '수락')).body;
    const c = (await http().post('/v1/challenges').set(auth(owner)).send({ ...CH, scope: 'group', groupId: g.id }).expect(201)).body.challenge.id;
    const first = await accept(mate, g.inviteCode).expect(200);
    expect(first.body.group.members.map((m: { nickname: string; isMe: boolean }) => m.isMe)).toEqual([false, true]);
    expect(first.body.group.challenges).toMatchObject([{ id: c, name: '같이 걷기', measure: 'count', period: 'week', isHabit: false, repeats: true, joined: false }]);
    expect(first.body.challenge).toBeNull();
    await accept(mate, g.inviteCode).expect(200);
    const [{ n }] = await db.query('SELECT count(*)::int AS n FROM group_members WHERE group_id = $1', [g.id]);
    expect(n).toBe(2);
    const withC = await accept(mate, g.inviteCode, { challengeId: c, target: 4 }).expect(200);
    expect(withC.body.challenge.challenge.myPeriod.target).toBe(4);
    expect(withC.body.group.challenges[0].joined).toBe(true);
  });

  it('수락 입력: 챌린지만·목표만은 400, 남의 그룹 챌린지는 404 이고 그룹 참여도 되돌림, 목표가 측정에 안 맞아도 되돌림', async () => {
    const g = (await makeGroup(owner, '입력')).body;
    const other = (await makeGroup(mate, '메이트 그룹')).body;
    const otherC = (await http().post('/v1/challenges').set(auth(mate)).send({ ...CH, scope: 'group', groupId: other.id }).expect(201)).body.challenge.id;
    const mineC = (await http().post('/v1/challenges').set(auth(owner)).send({ ...CH, scope: 'group', groupId: g.id }).expect(201)).body.challenge.id;
    await accept(stranger, g.inviteCode, { challengeId: mineC }).expect(400);
    await accept(stranger, g.inviteCode, { target: 3 }).expect(400);
    await accept(stranger, g.inviteCode, { challengeId: otherC, target: 3 }).expect(404);
    await accept(stranger, g.inviteCode, { challengeId: mineC, target: 3, minSessionMinutes: 10 }).expect(400); // count 는 1회 최소 없음
    const [{ n }] = await db.query('SELECT count(*)::int AS n FROM group_members WHERE group_id = $1', [g.id]);
    expect(n).toBe(1);
  });

  it('10명이 차면 11번째는 GROUP_FULL, 이미 멤버는 그대로 200. 나갔던 사람은 다시 들어오면 같은 행이 되살아남', async () => {
    const g = (await makeGroup(owner, '정원')).body;
    for (let i = 0; i < 9; i++) {
      const [{ id }] = await db.query(`INSERT INTO users (google_sub, nickname) VALUES ($1, $1) RETURNING id`, [`fill-${i}`]);
      await db.query('INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)', [g.id, id]);
    }
    expect((await preview(g.inviteCode).expect(200)).body).toMatchObject({ memberCount: 10, full: true });
    const full = await accept(mate, g.inviteCode).expect(409);
    expect(full.body.error.code).toBe('GROUP_FULL');
    await accept(owner, g.inviteCode).expect(200); // 이미 멤버
    // 한 명이 나가면 자리가 생김
    await db.query(`UPDATE group_members SET left_at = now() WHERE group_id = $1 AND user_id = (SELECT id FROM users WHERE google_sub = 'fill-0')`, [g.id]);
    await accept(mate, g.inviteCode).expect(200);
    // mate 가 나갔다 다시 들어오면 행 하나 그대로
    const mateId = await idOf('gr-mate');
    await db.query('UPDATE group_members SET left_at = now() WHERE group_id = $1 AND user_id = $2', [g.id, mateId]);
    await accept(mate, g.inviteCode).expect(200);
    const rows = await db.query('SELECT left_at FROM group_members WHERE group_id = $1 AND user_id = $2', [g.id, mateId]);
    expect(rows).toEqual([{ left_at: null }]);
  });

  it('초대 링크 다시 만들기는 주인만(멤버 403, 남 404). 옛 코드는 미리보기·수락 모두 404', async () => {
    const g = (await makeGroup(owner, '링크')).body;
    await accept(mate, g.inviteCode).expect(200);
    await http().post(`/v1/groups/${g.id}/invite-code`).set(auth(mate)).expect(403);
    await http().post(`/v1/groups/${g.id}/invite-code`).set(auth(stranger)).expect(404);
    const res = await http().post(`/v1/groups/${g.id}/invite-code`).set(auth(owner)).expect(200);
    expect(res.body.inviteCode).toMatch(CODE);
    expect(res.body.inviteCode).not.toBe(g.inviteCode);
    await preview(g.inviteCode).expect(404);
    await accept(stranger, g.inviteCode).expect(404);
    await accept(stranger, res.body.inviteCode).expect(200);
  });

  it('닫힌 그룹은 초대가 끝나고 목록에서도 빠진다', async () => {
    const g = (await makeGroup(owner, '닫힘')).body;
    await db.query('UPDATE groups SET closed_at = now() WHERE id = $1', [g.id]);
    await preview(g.inviteCode).expect(404);
    await accept(mate, g.inviteCode).expect(404);
    const names = ((await http().get('/v1/groups').set(auth(owner)).expect(200)).body.groups as { name: string }[]).map((x) => x.name);
    expect(names).not.toContain('닫힘');
  });
});
