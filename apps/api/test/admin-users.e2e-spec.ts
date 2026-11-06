import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { AdminUsersService } from './../src/admin/admin-users.service.js';
import { AdminCronsService } from './../src/admin/crons.service.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { setupApp } from './../src/setup.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };

// 관리자 26번(#52): 요약 3칸 · 사용자 줄(검색·커서·개수만) · 크론 카드(cron_runs). 로그인은 파일당 10회 아래로.
describe('GET /v1/admin/users · GET /v1/admin/crons', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const login = async (sub: string) =>
    (
      await http()
        .post('/v1/auth/google')
        .send({ idToken: `google:${sub}` })
        .expect(200)
    ).body.token as string;
  const idOf = async (sub: string) =>
    (await db.query(`SELECT id FROM users WHERE google_sub = $1`, [sub]))[0].id as string;
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  let admin: string;
  let ann: string;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useClass(FakeGoogle)
      .compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get<DataSource>(getDataSourceToken());
    await db.query('TRUNCATE users, inquiries, admin_actions, cron_runs CASCADE');
    admin = await login('adm');
    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [await idOf('adm')]);
    ann = await login('ann_100%');
    const bob = await login('bob');
    await login('cat');

    // ann: 챌린지 2개(하나는 끝냄) + 이번 주 기록 1개, 문의 1개. bob: 탈퇴. cat: 아무것도 안 함
    await http()
      .post('/v1/timetables')
      .set(as(ann))
      .send({ blocks: [SLEEP] })
      .expect(201);
    const mk = async (name: string) =>
      (
        await http()
          .post('/v1/challenges')
          .set(as(ann))
          .send({ name, measure: 'time', period: 'week', repeats: true, target: 60 })
          .expect(201)
      ).body.challenge.id as string;
    const read = await mk('독서');
    const gone = await mk('끝낼 것');
    await http().delete(`/v1/challenges/${gone}`).set(as(ann)).expect(204);
    await http()
      .post('/v1/records')
      .set(as(ann))
      .send({ clientEventId: randomUUID(), challengeId: read, minutes: 15, endedAt: new Date().toISOString() })
      .expect(201);
    await http().post('/v1/inquiries').set(as(ann)).send({ kind: 'bug', body: '안 돼요' }).expect(201);
    await http().delete('/v1/me').set(as(bob)).expect(204);
  });

  afterAll(async () => {
    await app.close();
  });

  const users = (qs = '') => http().get(`/v1/admin/users${qs}`).set(as(admin));

  it('요약 3칸: 탈퇴 빼고 사용자 수 · 이번 주 기록한 사람 · 답 안 한 문의', async () => {
    const res = await users().expect(200);
    expect(res.body.summary).toEqual({ users: 3, recordedThisWeek: 1, openInquiries: 1 });
  });

  it('사용자 줄: 새로 가입한 순, 챌린지 수는 끝낸 것 빼고, 탈퇴자는 "나간 사람" · 기록 시각·챌린지 이름은 안 나감', async () => {
    const res = await users().expect(200);
    expect(
      res.body.items.map((u: { nickname: string; deletedAt: string | null }) => (u.deletedAt ? u.nickname : 'live')),
    ).toEqual(['live', '나간 사람', 'live', 'live']);
    const annRow = res.body.items.find((u: { email: string | null }) => u.email === 'ann_100%@example.com');
    expect(annRow).toMatchObject({ challengeCount: 1, role: 'user', disabledAt: null });
    expect(Object.keys(annRow).sort()).toEqual([
      'challengeCount',
      'createdAt',
      'deletedAt',
      'disabledAt',
      'email',
      'id',
      'lastSeenAt',
      'name',
      'nickname',
      'role',
    ]);
  });

  it('검색은 닉네임·이름·이메일 일부, % _ 는 글자 그대로 · 커서로 이어짐 · 관리자 아니면 404', async () => {
    expect((await users('?q=ANN').expect(200)).body.items).toHaveLength(1); // 대소문자 무시
    expect((await users(`?q=${encodeURIComponent('_100%')}`).expect(200)).body.items).toHaveLength(1);
    expect((await users(`?q=${encodeURIComponent('%')}`).expect(200)).body.items).toHaveLength(1); // % 가 전부 맞지 않게
    const first = await users('?limit=2').expect(200);
    expect(first.body.items).toHaveLength(2);
    const next = await users(`?limit=2&cursor=${first.body.nextCursor}`).expect(200);
    expect(next.body.items).toHaveLength(2);
    expect(next.body.nextCursor).toBeNull();
    await http().get('/v1/admin/users').set(as(ann)).expect(404);
    await users(`?q=${'x'.repeat(51)}`).expect(400);
  });

  it('이번 주 = KST 월 00:00 부터 — 일 23:40~23:50 기록은 안 세고 월 00:00 은 셈(주를 넘는 기록은 겹치면 셈, #26), 막힌 사람 줄 · 나간 참여는 챌린지 수에서 빠짐', async () => {
    const svc = app.get(AdminUsersService);
    const now = new Date('2026-01-07T03:00:00Z'); // 수 12:00 KST, 이번 주 = 01-05 월
    const annId = await idOf('ann_100%');
    const [{ id: memberId }] = await db.query(`SELECT id FROM challenge_members WHERE user_id = $1 LIMIT 1`, [annId]);
    const put = (startedAt: string) =>
      db.query(
        `INSERT INTO records (user_id, member_id, client_event_id, started_at, ended_at, source) VALUES ($1, $2, gen_random_uuid(), $3, $3::timestamptz + interval '10 minutes', 'tap')`,
        [annId, memberId, startedAt],
      );
    await put('2026-01-04T14:40:00Z'); // 일 23:40~23:50 KST — 지난주
    expect((await svc.list({}, now)).summary.recordedThisWeek).toBe(0);
    await put('2026-01-04T15:00:00Z'); // 월 00:00 KST
    expect((await svc.list({}, now)).summary.recordedThisWeek).toBe(1);

    await db.query(`UPDATE challenge_members SET left_at = now() WHERE id = $1`, [memberId]);
    await db.query(`UPDATE users SET disabled_at = now() WHERE id = $1`, [annId]);
    const row = (await users('?q=ann').expect(200)).body.items[0];
    expect(row).toMatchObject({ challengeCount: 0, disabledAt: expect.any(String) });
    await db.query(`UPDATE users SET disabled_at = NULL WHERE id = $1`, [annId]); // 아래 테스트가 ann 토큰을 씀
  });

  it('검색 + 커서를 같이 · 탈퇴자는 닉네임(나간 사람 <id>)의 id 조각으로 안 걸림', async () => {
    const first = await users('?q=example.com&limit=1').expect(200); // 이메일이 있는 3명(탈퇴자는 이메일 지워짐)
    const second = await users(`?q=example.com&limit=2&cursor=${first.body.nextCursor}`).expect(200);
    expect([...first.body.items, ...second.body.items]).toHaveLength(3);
    expect(second.body.nextCursor).toBeNull();
    const bobId = (await db.query(`SELECT id FROM users WHERE google_sub = 'bob'`))[0].id as string;
    expect((await users(`?q=${bobId.slice(0, 8)}`).expect(200)).body.items).toHaveLength(0);
  });

  it('크론 카드: 안 돈 크론은 경고, 실패·8일 넘음도 경고', async () => {
    const res = await http().get('/v1/admin/crons').set(as(admin)).expect(200);
    expect(res.body).toEqual([
      { name: 'finalize_week', lastRunAt: null, lastOk: null, warn: true },
      { name: 'cleanup', lastRunAt: null, lastOk: null, warn: true },
      { name: 'dispatch', lastRunAt: null, lastOk: null, warn: true }, // 알림 발송(#29)
    ]);
    await http().get('/v1/admin/crons').set(as(ann)).expect(404);

    const now = new Date('2026-10-26T03:10:00Z'); // 월 12:10 KST
    await db.query(
      `INSERT INTO cron_runs (name, last_run_at, last_ok) VALUES ('finalize_week', '2026-10-26T03:05:00Z', true), ('cleanup', '2026-10-26T03:06:00Z', false), ('dispatch', now(), false)`,
    );
    const crons = app.get(AdminCronsService);
    expect((await crons.list(now)).map((c) => [c.name, c.warn])).toEqual([
      ['finalize_week', false],
      ['cleanup', true], // 마지막이 실패
      ['dispatch', true], // 마지막이 실패(매시 크론은 2시간 안 기준 — #29)
    ]);
    const nineDaysLater = new Date(now.getTime() + 9 * 86_400_000);
    expect((await crons.list(nineDaysLater))[0]!.warn).toBe(true); // 한 주 넘게 안 돎
  });

  it('막힌 사람 대신 탈퇴(#124) — 막힌 사람만, 내 계정·관리자 아님은 안 됨, 탈퇴와 같은 정리 + admin_actions', async () => {
    const cat = await idOf('cat');
    await http().post(`/v1/admin/users/${cat}/withdraw`).set(as(ann)).send({}).expect(404); // 관리자 아님
    expect((await http().post(`/v1/admin/users/${cat}/withdraw`).set(as(admin)).send({}).expect(400)).body.error.code).toBe(
      'VALIDATION',
    ); // 안 막힌 사람은 본인이 설정에서
    expect(
      (await http().post(`/v1/admin/users/${await idOf('adm')}/withdraw`).set(as(admin)).send({}).expect(409)).body.error.code,
    ).toBe('ADMIN_SELF');
    await http().patch(`/v1/admin/users/${cat}`).set(as(admin)).send({ disabled: true }).expect(200);
    await http().post(`/v1/admin/users/${cat}/withdraw`).set(as(admin)).send({ reason: '문의 #3 삭제 요청' }).expect(204);
    await http().post(`/v1/admin/users/${cat}/withdraw`).set(as(admin)).send({}).expect(204); // 멱등 — 기록은 한 번
    const [u] = await db.query(`SELECT name, email, deleted_at FROM users WHERE id = $1`, [cat]);
    expect(u.name).toBeNull();
    expect(u.email).toBeNull();
    expect(u.deleted_at).not.toBeNull();
    const acts = await db.query(`SELECT action, detail FROM admin_actions WHERE target_id = $1 AND action = 'withdraw_user'`, [cat]);
    expect(acts).toEqual([{ action: 'withdraw_user', detail: { reason: '문의 #3 삭제 요청' } }]);
    await http().post(`/v1/admin/users/00000000-0000-4000-8000-000000000000/withdraw`).set(as(admin)).send({}).expect(404);
  });
});
