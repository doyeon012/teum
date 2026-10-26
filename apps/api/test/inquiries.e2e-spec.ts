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

// 문의(#51): 보내기(기기·브라우저는 헤더로), 내 문의 목록(커서), 관리자 답변·닫기 + admin_actions, 1분 5회.
describe('POST·GET /v1/inquiries · GET·PATCH /v1/admin/inquiries', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const login = async (sub: string) => (await http().post('/v1/auth/google').send({ idToken: `google:${sub}` }).expect(200)).body.token as string;
  const idOf = async (sub: string) => (await db.query(`SELECT id FROM users WHERE google_sub = $1`, [sub]))[0].id as string;
  let admin: string;
  let adminId: string;
  let ann: string;
  let bob: string;
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const send = (token: string, body: object, ip = '203.0.113.20') =>
    http()
      .post('/v1/inquiries')
      .set(as(token))
      .set('X-Client', 'web/1.0.3')
      .set('User-Agent', 'Mozilla/5.0 (iPhone) Safari/17')
      .set('X-Forwarded-For', ip)
      .send(body);

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useClass(FakeGoogle)
      .compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get<DataSource>(getDataSourceToken());
    await db.query('TRUNCATE users, inquiries, admin_actions CASCADE');
    admin = await login('adm');
    adminId = await idOf('adm');
    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [adminId]);
    ann = await login('ann');
    bob = await login('bob');
  });

  afterAll(async () => {
    await app.close();
  });

  it('보내면 받았어요(open) — 기기는 X-Client, 브라우저는 User-Agent 로 서버가 채운다', async () => {
    const res = await send(ann, { kind: 'bug', body: '  타이머를 껐는데 기록이 두 개 생겼어요  ' }).expect(201);
    expect(res.body).toMatchObject({ kind: 'bug', body: '타이머를 껐는데 기록이 두 개 생겼어요', status: 'open', answer: null, answeredAt: null });
    const [row] = await db.query(`SELECT client, user_agent FROM inquiries WHERE id = $1`, [res.body.id]);
    expect(row).toEqual({ client: 'web/1.0.3', user_agent: 'Mozilla/5.0 (iPhone) Safari/17' });
  });

  it('검증: 종류 3개 밖·빈 내용·2000자 넘음은 400', async () => {
    await send(ann, { kind: 'love', body: 'x' }, '203.0.113.21').expect(400);
    await send(ann, { kind: 'idea', body: '   ' }, '203.0.113.21').expect(400);
    await send(ann, { kind: 'idea', body: 'x'.repeat(2001) }, '203.0.113.21').expect(400);
  });

  it('내 문의는 내 것만, 새것부터, 커서로 이어진다', async () => {
    await send(ann, { kind: 'idea', body: '그룹 이름 바꾸고 싶어요' }, '203.0.113.22').expect(201);
    await send(bob, { kind: 'other', body: '밥의 문의' }, '203.0.113.22').expect(201);
    const first = await http().get('/v1/inquiries?limit=1').set(as(ann)).expect(200);
    expect(first.body.items.map((i: { body: string }) => i.body)).toEqual(['그룹 이름 바꾸고 싶어요']);
    expect(first.body.nextCursor).toEqual(expect.any(String));
    const next = await http().get(`/v1/inquiries?limit=1&cursor=${first.body.nextCursor}`).set(as(ann)).expect(200);
    expect(next.body.items.map((i: { body: string }) => i.body)).toEqual(['타이머를 껐는데 기록이 두 개 생겼어요']);
    expect(next.body.nextCursor).toBeNull();
  });

  it('관리자: 답 안 함 목록 → 답변 → 사용자 목록에 답변 왔어요, admin_actions 에 전·후', async () => {
    await http().get('/v1/admin/inquiries').set(as(ann)).expect(404); // 관리자 아니면 있다는 것도 안 알림
    const open = await http().get('/v1/admin/inquiries').set(as(admin)).expect(200);
    expect(open.body.items).toHaveLength(3);
    const bug = open.body.items.find((i: { kind: string }) => i.kind === 'bug');
    expect(bug).toMatchObject({ nickname: expect.stringMatching(/^틈러\d{4}$/), client: 'web/1.0.3', userAgent: expect.stringContaining('Safari') });

    const answered = await http().patch(`/v1/admin/inquiries/${bug.id}`).set(as(admin)).send({ answer: '하나 지웠어요' }).expect(200);
    expect(answered.body).toMatchObject({ status: 'answered', answer: '하나 지웠어요', answeredAt: expect.any(String) });
    // 같은 답을 또 보내면 기록 없이 그대로
    await http().patch(`/v1/admin/inquiries/${bug.id}`).set(as(admin)).send({ answer: '하나 지웠어요' }).expect(200);
    // 고쳐 쓰면 덮어씀
    await http().patch(`/v1/admin/inquiries/${bug.id}`).set(as(admin)).send({ answer: '하나 지웠고 다음 버전에서 막을게요' }).expect(200);

    const mine = await http().get('/v1/inquiries').set(as(ann)).expect(200);
    expect(mine.body.items.find((i: { id: string }) => i.id === bug.id)).toMatchObject({ status: 'answered', answer: '하나 지웠고 다음 버전에서 막을게요' });
    expect((await http().get('/v1/admin/inquiries?status=answered').set(as(admin)).expect(200)).body.items).toHaveLength(1);

    const actions = await db.query(`SELECT action, detail FROM admin_actions WHERE target_id = $1 ORDER BY created_at`, [bug.id]);
    expect(actions).toEqual([
      { action: 'answer_inquiry', detail: { before: { status: 'open', answer: null }, after: { status: 'answered', answer: '하나 지웠어요' } } },
      {
        action: 'answer_inquiry',
        detail: { before: { status: 'answered', answer: '하나 지웠어요' }, after: { status: 'answered', answer: '하나 지웠고 다음 버전에서 막을게요' } },
      },
    ]);
  });

  it('닫기: 답 없이 닫으면 closed(답변 null), 두 번 닫아도 기록 한 번 · answer·close 둘 다/둘 다 없음은 400 · 없는 문의 404', async () => {
    const [idea] = await db.query(`SELECT id FROM inquiries WHERE kind = 'idea'`);
    await http().patch(`/v1/admin/inquiries/${idea.id}`).set(as(admin)).send({}).expect(400);
    await http().patch(`/v1/admin/inquiries/${idea.id}`).set(as(admin)).send({ answer: 'x', close: true }).expect(400);
    await http().patch(`/v1/admin/inquiries/${idea.id}`).set(as(admin)).send({ close: false }).expect(400);
    const closed = await http().patch(`/v1/admin/inquiries/${idea.id}`).set(as(admin)).send({ close: true }).expect(200);
    expect(closed.body).toMatchObject({ status: 'closed', answer: null });
    await http().patch(`/v1/admin/inquiries/${idea.id}`).set(as(admin)).send({ close: true }).expect(200);
    const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM admin_actions WHERE target_id = $1`, [idea.id]);
    expect(n).toBe(1);
    await http().patch('/v1/admin/inquiries/00000000-0000-4000-8000-000000000000').set(as(admin)).send({ close: true }).expect(404);
    await http().patch(`/v1/admin/inquiries/${idea.id}`).set(as(ann)).send({ close: true }).expect(404); // 관리자 아니면 PATCH 도 404
  });

  it('null 은 400(IsOptional 이 null 을 통과시켜 답 없는 answered 가 되던 것, 리뷰 10-26) · 답한 문의를 닫아도 답변은 남고, 같은 답을 다시 보내면 그대로', async () => {
    const [bug] = await db.query(`SELECT id FROM inquiries WHERE kind = 'bug'`);
    await http().patch(`/v1/admin/inquiries/${bug.id}`).set(as(admin)).send({ answer: null }).expect(400);
    await http().patch(`/v1/admin/inquiries/${bug.id}`).set(as(admin)).send({ close: null }).expect(400);
    const closed = await http().patch(`/v1/admin/inquiries/${bug.id}`).set(as(admin)).send({ close: true }).expect(200);
    expect(closed.body).toMatchObject({ status: 'closed', answer: '하나 지웠고 다음 버전에서 막을게요' });
    const same = await http().patch(`/v1/admin/inquiries/${bug.id}`).set(as(admin)).send({ answer: '하나 지웠고 다음 버전에서 막을게요' }).expect(200);
    expect(same.body.status).toBe('closed');
    const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM admin_actions WHERE target_id = $1`, [bug.id]);
    expect(n).toBe(3); // 답 2번 + 닫기 1번
  });

  it('탈퇴한 사람의 문의는 남고, 관리자에겐 "나간 사람"으로 — 닉네임이 "나간 사람 …" 인 살아 있는 사람은 그대로', async () => {
    await http().patch('/v1/me').set(as(ann)).send({ nickname: '나간 사람 a' }).expect(200);
    await send(ann, { kind: 'other', body: '닉네임 장난' }, '203.0.113.23').expect(201);
    expect((await http().get('/v1/admin/inquiries').set(as(admin)).expect(200)).body.items[0].nickname).toBe('나간 사람 a');
    await db.query(`DELETE FROM inquiries WHERE body = '닉네임 장난'`);
    await http().delete('/v1/me').set(as(bob)).expect(204);
    const open = await http().get('/v1/admin/inquiries').set(as(admin)).expect(200);
    expect(open.body.items.map((i: { nickname: string }) => i.nickname)).toEqual(['나간 사람']);
  });

  it('보내기는 1분 5회, 6번째는 429', async () => {
    for (let i = 0; i < 5; i++) await send(ann, { kind: 'other', body: `${i}` }, '203.0.113.29').expect(201);
    await send(ann, { kind: 'other', body: '6' }, '203.0.113.29').expect(429);
  });
});
