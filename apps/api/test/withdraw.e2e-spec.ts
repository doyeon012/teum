import { randomUUID } from 'node:crypto';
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

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };
const CLINIC = { weekday: 1, startMin: 600, endMin: 660, kind: 'fixed', label: '병원 치료' };

// 탈퇴 정책(#90 A안, 11-03): 확정 숫자(user_weeks·member_periods)만 남기고 개인 내용은 지운다.
describe('탈퇴 — 개인 내용 지우기', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const tokenOf = async (sub: string) => (await http().post('/v1/auth/google').send({ idToken: `google:${sub}` }).expect(200)).body.token as string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('기록·시간표 일정·카테고리·이번 주만 다른 일정은 지우고, 혼자 챌린지 이름·문의 본문은 가리고, 확정 숫자는 남김', async () => {
    const t = await tokenOf('wd-user');
    const [{ id: userId }] = await db.query(`SELECT id FROM users WHERE google_sub = 'wd-user'`);
    await http().post('/v1/timetables').set(auth(t)).send({ blocks: [SLEEP, CLINIC] }).expect(201);
    await http().get('/v1/weeks/current').set(auth(t)).expect(200); // user_weeks 행 생김
    const monday = kstWeekStart(new Date());
    await http()
      .put('/v1/weeks/current/exceptions')
      .set(auth(t))
      .send({ exceptions: [{ date: monday, startMin: 840, endMin: 900, label: '상담', removes: false }] })
      .expect(200);
    const ch = (await http().post('/v1/challenges').set(auth(t)).send({ name: '우울증 일기', measure: 'time', period: 'week', repeats: true, target: 60 }).expect(201)).body
      .challenge.id as string;
    await http().post('/v1/records').set(auth(t)).send({ clientEventId: randomUUID(), challengeId: ch, minutes: 10 }).expect(201);
    await http().post('/v1/inquiries').set(auth(t)).send({ kind: 'other', body: '개인적인 사정이 있어요' }).expect(201);

    await http().delete('/v1/me').set(auth(t)).expect(204);

    const count = async (sql: string) => ((await db.query(sql, [userId])) as [{ n: number }])[0].n;
    expect(await count('SELECT count(*)::int AS n FROM records WHERE user_id = $1')).toBe(0);
    expect(await count('SELECT count(*)::int AS n FROM timetable_blocks b JOIN timetables t ON t.id = b.timetable_id WHERE t.user_id = $1')).toBe(0);
    expect(await count(`SELECT count(*)::int AS n FROM timetables WHERE user_id = $1 AND name NOT LIKE '(탈퇴 %'`)).toBe(0);
    expect(await count('SELECT count(*)::int AS n FROM categories WHERE user_id = $1')).toBe(0);
    expect(await count('SELECT count(*)::int AS n FROM week_exceptions WHERE user_id = $1')).toBe(0);
    const [c] = await db.query('SELECT name, archived_at FROM challenges WHERE id = $1', [ch]);
    expect(c.name).toBe('(탈퇴)');
    expect(c.archived_at).not.toBeNull();
    const [q] = await db.query('SELECT body FROM inquiries WHERE user_id = $1', [userId]);
    expect(q.body).toBe('(탈퇴)');
    // 남는 것: 확정 숫자 쪽 행
    expect(await count('SELECT count(*)::int AS n FROM user_weeks WHERE user_id = $1')).toBeGreaterThan(0);
    expect(await count('SELECT count(*)::int AS n FROM member_periods p JOIN challenge_members m ON m.id = p.member_id WHERE m.user_id = $1')).toBeGreaterThan(0);
    // 개인 내용 글자가 DB 어디에도 안 남음(이름이 들어갈 만한 칸들)
    const leftovers = await db.query(
      `SELECT 1 FROM timetable_blocks WHERE label = '병원 치료' UNION ALL SELECT 1 FROM challenges WHERE name = '우울증 일기'
       UNION ALL SELECT 1 FROM inquiries WHERE body LIKE '%사정%' UNION ALL SELECT 1 FROM week_exceptions WHERE label = '상담'`,
    );
    expect(leftovers).toEqual([]);
  });
});
