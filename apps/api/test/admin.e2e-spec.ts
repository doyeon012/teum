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

// 관리자 역할 + 가드(#49). 첫 관리자는 API 가 아니라 DB 에서 role 을 바꿔 만든다(인프라 문서). 로그인은 파일당 10회 아래로.
describe('/v1/admin/users (role · 로그인 막기 · 마지막 접속)', () => {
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
  const idOf = async (sub: string) =>
    (await db.query(`SELECT id FROM users WHERE google_sub = $1`, [sub]))[0].id as string;
  const patchUser = (token: string, id: string, body: object) =>
    http().patch(`/v1/admin/users/${id}`).set('Authorization', `Bearer ${token}`).send(body);
  const me = (token: string) => http().get('/v1/me').set('Authorization', `Bearer ${token}`);

  let admin: string; // 토큰
  let adminId: string;
  let bob: string;
  let bobId: string;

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
    admin = await tokenOf('adm');
    bob = await tokenOf('bob');
    adminId = await idOf('adm');
    bobId = await idOf('bob');
  });

  afterAll(async () => {
    await app.close();
  });

  it('관리자가 아니면 /v1/admin/* 은 404 (있다는 것도 안 알림)', async () => {
    const res = await patchUser(bob, adminId, { disabled: true }).expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    await patchUser(admin, bobId, { disabled: true }).expect(404); // 아직 admin 아님
  });

  it('DB 에서 role 을 admin 으로 바꾸면 다음 요청부터 통과 (가드가 요청마다 읽음)', async () => {
    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [adminId]);
    expect((await me(admin).expect(200)).body.role).toBe('admin');
    await patchUser(admin, bobId, {}).expect(400); // 바꿀 칸 없음
    await patchUser(admin, '00000000-0000-4000-8000-000000000000', { disabled: true }).expect(404);
    await patchUser(admin, 'not-a-uuid', { disabled: true }).expect(400);
  });

  it('막으면 그 사람 토큰은 다음 요청부터 403 LOGIN_BLOCKED, admin_actions 에 전·후·이유', async () => {
    await me(bob).expect(200);
    const res = await patchUser(admin, bobId, { disabled: true, reason: '스팸' }).expect(200);
    expect(res.body.disabledAt).toBeTruthy();
    const blocked = await me(bob).expect(403);
    expect(blocked.body.error.code).toBe('LOGIN_BLOCKED');
    // 다시 로그인도 403
    const login = await http().post('/v1/auth/google').send({ idToken: 'google:bob' }).expect(403);
    expect(login.body.error.code).toBe('LOGIN_BLOCKED');

    const rows = await db.query(`SELECT * FROM admin_actions WHERE target_id = $1 ORDER BY created_at`, [bobId]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ admin_id: adminId, action: 'disable_user', target_type: 'user' });
    expect(rows[0].detail.before).toMatchObject({ disabledAt: null, role: 'user' });
    expect(rows[0].detail.after.disabledAt).toBeTruthy();
    expect(rows[0].detail.reason).toBe('스팸');
  });

  it('이미 그 상태면 기록 안 남김, 풀면 같은 토큰이 다시 통과(token_version 그대로)', async () => {
    await patchUser(admin, bobId, { disabled: true }).expect(200);
    expect(await db.query(`SELECT count(*)::int AS n FROM admin_actions WHERE target_id = $1`, [bobId])).toEqual([{ n: 1 }]);
    const res = await patchUser(admin, bobId, { disabled: false }).expect(200);
    expect(res.body.disabledAt).toBeNull();
    await me(bob).expect(200);
    const rows = await db.query(`SELECT action FROM admin_actions WHERE target_id = $1 ORDER BY created_at`, [bobId]);
    expect(rows.map((r: { action: string }) => r.action)).toEqual(['disable_user', 'enable_user']);
  });

  it('role 바꾸기: 올리면 그 사람도 /admin 통과, 내 계정은 409 ADMIN_SELF', async () => {
    await patchUser(admin, bobId, { role: 'admin' }).expect(200);
    await patchUser(bob, adminId, {}).expect(400); // 404 가 아니라 400 = 가드 통과
    const self = await patchUser(admin, adminId, { role: 'user' }).expect(409);
    expect(self.body.error.code).toBe('ADMIN_SELF');
    await patchUser(admin, adminId, { disabled: true }).expect(409);
    await patchUser(admin, adminId, { role: 'admin' }).expect(200); // 이미 그 상태 = 200
    await patchUser(bob, adminId, { role: 'user' }).expect(200); // 남이 내리는 건 됨(bob 이 남음)
    await patchUser(admin, bobId, {}).expect(404);
  });

  it('가드 뒤에 내려간 관리자는 트랜잭션 안에서 다시 걸려 404 (관리자 0명 방지)', async () => {
    // 둘 다 관리자로(앞 테스트 끝은 adm=user·bob=admin). bob 이 adm 을 내린 뒤 adm 의 요청이 들어오면(가드는 통과했어도) 404
    await patchUser(bob, adminId, { role: 'admin' }).expect(200);
    await patchUser(bob, adminId, { role: 'user' }).expect(200);
    await patchUser(admin, bobId, { role: 'user' }).expect(404);
    expect((await me(bob).expect(200)).body.role).toBe('admin');
    // 동시에 서로 내리기: 두 행을 id 순으로 잠가 줄을 세운다 → 하나만 성공, 관리자 1명 남음
    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [adminId]);
    const [x, y] = await Promise.all([patchUser(admin, bobId, { role: 'user' }), patchUser(bob, adminId, { role: 'user' })]);
    expect([x.status, y.status].sort()).toEqual([200, 404]);
    const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND deleted_at IS NULL`);
    expect(n).toBe(1);
    // 뒤 테스트를 위해 adm 을 관리자로, bob 은 user 로
    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [adminId]);
    await db.query(`UPDATE users SET role = 'user' WHERE id = $1`, [bobId]);
    await patchUser(admin, bobId, { role: 'user' }).expect(200);
  });

  it('탈퇴한 사용자는 404 (막기와 섞지 않음)', async () => {
    await db.query(`UPDATE users SET deleted_at = now() WHERE id = $1`, [adminId]);
    await patchUser(bob, adminId, { disabled: true }).expect(404);
  });

  it('last_seen_at 은 오늘(KST) 전일 때만 갱신 — 하루 1번', async () => {
    await db.query(`UPDATE users SET last_seen_at = now() - interval '2 days' WHERE id = $1`, [bobId]);
    await me(bob).expect(200);
    const [a] = await db.query(`SELECT last_seen_at FROM users WHERE id = $1`, [bobId]);
    expect(Date.now() - new Date(a.last_seen_at).getTime()).toBeLessThan(10_000);
    await me(bob).expect(200);
    const [b] = await db.query(`SELECT last_seen_at FROM users WHERE id = $1`, [bobId]);
    expect(b.last_seen_at).toEqual(a.last_seen_at);
  });
});
