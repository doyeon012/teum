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

// 로그인 기록(#50): 성공·실패 기록, 관리자 조회(커서·필터·IP 가림), 90일 정리. 로그인은 파일당 10회 아래로(1분 제한).
type Page = { body: { items: { id: string }[]; nextCursor: string | null } }; // 커서 루프에서 res 타입을 못 좁혀서(TS7022)

describe('login_events · GET /v1/admin/login-events · cleanup', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const login = (sub: string, client = 'web/1.0.0') =>
    http()
      .post('/v1/auth/google')
      .set('X-Client', client)
      .set('X-Forwarded-For', '203.0.113.77')
      .send({ idToken: `google:${sub}` });
  const idOf = async (sub: string) =>
    (await db.query(`SELECT id FROM users WHERE google_sub = $1`, [sub]))[0].id as string;
  let admin: string;
  let adminId: string;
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
    await db.query('TRUNCATE users, login_events CASCADE');
    admin = (await login('adm', 'ios/1.2.0').expect(200)).body.token;
    adminId = await idOf('adm');
    await db.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [adminId]);
  });

  afterAll(async () => {
    await app.close();
  });

  const list = (qs = '') => http().get(`/v1/admin/login-events${qs}`).set('Authorization', `Bearer ${admin}`);

  it('성공·실패(구글 토큰 불량·막힘·탈퇴)가 한 줄씩 — 막힌 계정 실패 줄에는 이유와 사람이 보인다', async () => {
    await login('bob').expect(200);
    bobId = await idOf('bob');
    await http().post('/v1/auth/google').send({ idToken: 'nope-nope-nope' }).expect(401);
    await db.query(`UPDATE users SET disabled_at = now() WHERE id = $1`, [bobId]);
    await login('bob').expect(403);
    await db.query(`UPDATE users SET disabled_at = NULL, deleted_at = now() WHERE id = $1`, [bobId]);
    await login('bob').expect(403);

    const res = await list().expect(200);
    expect(res.body.nextCursor).toBeNull();
    const rows = res.body.items.map((i: { result: string; reason: string | null; userId: string | null }) => [
      i.result,
      i.reason,
      i.userId,
    ]);
    expect(rows).toEqual([
      ['fail', 'deleted', bobId],
      ['fail', 'disabled', bobId],
      ['fail', 'google_token', null],
      ['success', null, bobId],
      ['success', null, adminId],
    ]);
    expect(res.body.items[0]).toMatchObject({ client: 'web/1.0.0', ip: '203.0.x.x' }); // IP 뒷자리 가림(trust proxy 로 X-Forwarded-For)
    expect(res.body.items[2].client).toBeNull(); // X-Client 안 보냄
    expect(res.body.items[4]).toMatchObject({ nickname: expect.stringMatching(/^틈러\d{4}$/), client: 'ios/1.2.0' });
  });

  it('필터 userId · result, 관리자 아니면 404', async () => {
    expect((await list(`?result=fail`).expect(200)).body.items).toHaveLength(3);
    expect((await list(`?userId=${adminId}`).expect(200)).body.items).toHaveLength(1);
    expect((await list(`?userId=${bobId}&result=success`).expect(200)).body.items).toHaveLength(1);
    await list(`?result=maybe`).expect(400);
    await list(`?limit=0`).expect(400);
    const user = (await login('carol').expect(200)).body.token;
    await http().get('/v1/admin/login-events').set('Authorization', `Bearer ${user}`).expect(404);
  });

  it('커서: limit 2 씩 넘기면 겹치거나 빠지는 줄 없이 끝까지', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 10; i++) {
      const res: Page = await list(`?limit=2${cursor ? `&cursor=${cursor}` : ''}`).expect(200);
      seen.push(...res.body.items.map((x: { id: string }) => x.id));
      cursor = res.body.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toHaveLength(6); // 위 5 + carol 성공
    expect(new Set(seen).size).toBe(6);
    await list(`?cursor=garbage`).expect(400);
    await list(
      `?cursor=${Buffer.from('2026-01-01T00:00:00Z|ffffffffffffffffffffffffffffffffffff').toString('base64url')}`,
    ).expect(400);
  });

  it('커서: 같은 ms 안의 여러 줄(µs 차이)도 안 빠진다', async () => {
    const at = '2026-01-01 00:00:00.123456+00';
    for (let i = 0; i < 4; i++) {
      await db.query(
        `INSERT INTO login_events (user_id, result, created_at) VALUES ($1, 'success', $2::timestamptz + ($3 || ' microseconds')::interval)`,
        [adminId, at, String(i)],
      );
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 20; i++) {
      const res: Page = await list(`?limit=1${cursor ? `&cursor=${cursor}` : ''}`).expect(200);
      seen.push(...res.body.items.map((x: { id: string }) => x.id));
      cursor = res.body.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toHaveLength(10);
    expect(new Set(seen).size).toBe(10);
    await db.query(`DELETE FROM login_events WHERE created_at < '2026-02-01'`);
  });

  it('cleanup: 90일 지난 줄만 지운다', async () => {
    await db.query(`UPDATE login_events SET created_at = now() - interval '91 days' WHERE user_id = $1`, [adminId]);
    await db.query(`UPDATE login_events SET created_at = now() - interval '89 days' WHERE reason = 'google_token'`);
    const res = await http().post('/v1/internal/cleanup').set('X-Cron-Secret', 'e2e-cron-secret').expect(200);
    expect(res.body.note).toBe('login_events 1줄 · 알림 0줄 · 지운 기록 0줄 삭제'); // 알림 30일 정리(#29)도 같은 크론
    expect((await list().expect(200)).body.items).toHaveLength(5);
  });
});
