import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { setupApp } from './../src/setup.js';
import { CleanupWithdrawnGroupMembers1793900000000 } from './../src/migrations/1793900000000-CleanupWithdrawnGroupMembers.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

const CH = { name: '같이 걷기', measure: 'time', period: 'week', repeats: true, target: 60 };

// 그룹 나가기·탈퇴 정리(#41). 끝 기준: 그룹을 나가도 내 기록이 사라지지 않는다. 로그인은 파일당 10회 아래로.
describe('그룹 나가기 · 탈퇴', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const tokenOf = async (sub: string) => (await http().post('/v1/auth/google').send({ idToken: `google:${sub}` }).expect(200)).body.token as string;
  const idOf = async (sub: string) => ((await db.query('SELECT id FROM users WHERE google_sub = $1', [sub])) as { id: string }[])[0].id;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const leave = (t: string, groupId: string) => http().delete(`/v1/groups/${groupId}/members/me`).set(auth(t));
  const groupsOf = async (t: string) => (await http().get('/v1/groups').set(auth(t)).expect(200)).body.groups as { id: string; isOwner: boolean; members: { nickname: string }[] }[];
  const record = (t: string, challengeId: string) => http().post('/v1/records').set(auth(t)).send({ clientEventId: randomUUID(), challengeId, minutes: 5 });
  let a: string; // 주인
  let b: string;
  let c: string;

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
    a = await tokenOf('lv-a');
    b = await tokenOf('lv-b');
    c = await tokenOf('lv-c');
  });

  afterAll(async () => {
    await app.close();
  });

  it('나가면 그룹·그룹 챌린지에서 빠지고 새 기록은 404, 지난 기록은 그대로 — 주인이 나가면 먼저 온 사람이 주인, 마지막이면 닫힘', async () => {
    const g = (await http().post('/v1/groups').set(auth(a)).send({ name: '아침반' }).expect(201)).body;
    await http().post(`/v1/invites/${g.inviteCode}/accept`).set(auth(c)).send({}).expect(200); // c 가 b 보다 먼저
    await http().post(`/v1/invites/${g.inviteCode}/accept`).set(auth(b)).send({}).expect(200);
    const chId = (await http().post('/v1/challenges').set(auth(a)).send({ ...CH, scope: 'group', groupId: g.id }).expect(201)).body.challenge.id as string;
    await http().post(`/v1/challenges/${chId}/members`).set(auth(b)).send({ target: 30 }).expect(201);
    await http().post(`/v1/challenges/${chId}/members`).set(auth(c)).send({ target: 30 }).expect(201);
    await record(a, chId).expect(201);
    await record(b, chId).expect(201);
    const before = (await db.query('SELECT count(*)::int AS n FROM records WHERE deleted_at IS NULL')) as [{ n: number }];

    // b 가 나감
    await leave(b, g.id).expect(204);
    await leave(b, g.id).expect(404); // 이미 나감
    expect((await groupsOf(b)).map((x) => x.id)).not.toContain(g.id);
    await record(b, chId).expect(404); // 그 그룹 챌린지 참여도 끊김
    expect(((await http().get('/v1/challenges').set(auth(b)).expect(200)).body.challenges as { id: string }[]).map((x) => x.id)).not.toContain(chId);

    // 주인 a 가 나감 → 남은 사람 중 먼저 들어온 c 가 주인, a 가 만든 그룹 챌린지도 c 에게
    await leave(a, g.id).expect(204);
    const cView = (await groupsOf(c)).find((x) => x.id === g.id);
    expect(cView?.isOwner).toBe(true);
    expect(cView?.members.map((m) => m.nickname)).toHaveLength(1);
    await http().patch(`/v1/challenges/${chId}`).set(auth(c)).send({ name: '같이 걷기 2' }).expect(200); // 넘겨받아 이름도 고침

    // 마지막 c 가 나감 → 닫힘, 초대 링크 끝
    await leave(c, g.id).expect(204);
    const [{ closed_at }] = await db.query('SELECT closed_at FROM groups WHERE id = $1', [g.id]);
    expect(closed_at).not.toBeNull();
    await http().get(`/v1/invites/${g.inviteCode}`).expect(404);

    // 끝 기준: 기록은 하나도 안 사라짐
    const after = (await db.query('SELECT count(*)::int AS n FROM records WHERE deleted_at IS NULL')) as [{ n: number }];
    expect(after[0].n).toBe(before[0].n);
  });

  it('탈퇴하면 그룹을 전부 나가고(주인이면 넘김·혼자면 닫힘) 다른 멤버 목록에서 빠짐', async () => {
    const d = await tokenOf('lv-d');
    const e = await tokenOf('lv-e');
    const g1 = (await http().post('/v1/groups').set(auth(d)).send({ name: '디의 그룹' }).expect(201)).body;
    const g2 = (await http().post('/v1/groups').set(auth(e)).send({ name: '이의 그룹' }).expect(201)).body;
    await http().post(`/v1/invites/${g1.inviteCode}/accept`).set(auth(e)).send({}).expect(200);
    await http().post(`/v1/invites/${g2.inviteCode}/accept`).set(auth(d)).send({}).expect(200);
    const solo = (await http().post('/v1/groups').set(auth(d)).send({ name: '혼자 그룹' }).expect(201)).body;

    await http().delete('/v1/me').set(auth(d)).expect(204);
    const dId = await idOf('lv-d');
    const active = (await db.query('SELECT count(*)::int AS n FROM group_members WHERE user_id = $1 AND left_at IS NULL', [dId])) as [{ n: number }];
    expect(active[0].n).toBe(0);
    const eGroups = await groupsOf(e);
    expect(eGroups.find((x) => x.id === g1.id)?.isOwner).toBe(true); // d 가 주인이던 그룹 → e
    expect(eGroups.find((x) => x.id === g2.id)?.members).toHaveLength(1);
    const [{ closed_at }] = await db.query('SELECT closed_at FROM groups WHERE id = $1', [solo.id]);
    expect(closed_at).not.toBeNull(); // 혼자였던 그룹은 닫힘
    await http().delete('/v1/me').set(auth(d)).expect(401); // 토큰이 끊겨 다시 못 부름(두 번째 탈퇴는 로그인부터 막힘)
  });

  it('주인과 다음 사람이 동시에 탈퇴해도 교착 없이 둘 다 204, 남은 사람이 주인(리뷰 #41)', async () => {
    const f = await tokenOf('lv-f');
    const gTok = await tokenOf('lv-g');
    const h = await tokenOf('lv-h');
    const grp = (await http().post('/v1/groups').set(auth(f)).send({ name: '동시' }).expect(201)).body;
    await http().post(`/v1/invites/${grp.inviteCode}/accept`).set(auth(gTok)).send({}).expect(200);
    await http().post(`/v1/invites/${grp.inviteCode}/accept`).set(auth(h)).send({}).expect(200);
    const [r1, r2] = await Promise.all([http().delete('/v1/me').set(auth(f)), http().delete('/v1/me').set(auth(gTok))]);
    expect([r1.status, r2.status]).toEqual([204, 204]);
    const hView = (await groupsOf(h)).find((x) => x.id === grp.id);
    expect(hView?.isOwner).toBe(true);
    expect(hView?.members).toHaveLength(1);
  });

  it('마이그레이션: #41 전에 탈퇴한 주인·멤버를 정리(남은 첫 사람이 주인, 아무도 없으면 닫힘)', async () => {
    const mk = async (sub: string) => ((await db.query(`INSERT INTO users (google_sub, nickname) VALUES ($1, $1) RETURNING id`, [sub])) as { id: string }[])[0].id;
    const [x, y] = [await mk('old-x'), await mk('old-y')];
    const [{ id: g1 }] = await db.query(`INSERT INTO groups (owner_id, name, invite_code) VALUES ($1, '옛 그룹', 'OLDGROUPAA') RETURNING id`, [x]);
    const [{ id: g2 }] = await db.query(`INSERT INTO groups (owner_id, name, invite_code) VALUES ($1, '옛 혼자', 'OLDGROUPBB') RETURNING id`, [x]);
    await db.query('INSERT INTO group_members (group_id, user_id) VALUES ($1, $2), ($1, $3), ($4, $2)', [g1, x, y, g2]);
    await db.query(`UPDATE users SET deleted_at = now() WHERE id = $1`, [x]); // 옛 탈퇴: users 만 바뀜
    const qr = db.createQueryRunner();
    try {
      await new CleanupWithdrawnGroupMembers1793900000000().up(qr);
    } finally {
      await qr.release();
    }
    const [g1Row] = await db.query('SELECT owner_id, closed_at FROM groups WHERE id = $1', [g1]);
    expect(g1Row).toMatchObject({ owner_id: y, closed_at: null });
    const [g2Row] = await db.query('SELECT closed_at FROM groups WHERE id = $1', [g2]);
    expect(g2Row.closed_at).not.toBeNull();
    const [{ n }] = await db.query('SELECT count(*)::int AS n FROM group_members WHERE user_id = $1 AND left_at IS NULL', [x]);
    expect(n).toBe(0);
  });
});
