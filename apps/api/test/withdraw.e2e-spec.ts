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
  const tokenOf = async (sub: string) =>
    (
      await http()
        .post('/v1/auth/google')
        .send({ idToken: `google:${sub}` })
        .expect(200)
    ).body.token as string;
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
    await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [SLEEP, CLINIC] })
      .expect(201);
    await http().get('/v1/weeks/current').set(auth(t)).expect(200); // user_weeks 행 생김
    const monday = kstWeekStart(new Date());
    await http()
      .put('/v1/weeks/current/exceptions')
      .set(auth(t))
      .send({ exceptions: [{ date: monday, startMin: 840, endMin: 900, label: '상담', removes: false }] })
      .expect(200);
    const ch = (
      await http()
        .post('/v1/challenges')
        .set(auth(t))
        .send({ name: '우울증 일기', measure: 'time', period: 'week', repeats: true, target: 60 })
        .expect(201)
    ).body.challenge.id as string;
    await http()
      .post('/v1/records')
      .set(auth(t))
      .send({ clientEventId: randomUUID(), challengeId: ch, minutes: 10 })
      .expect(201);
    await http().post('/v1/inquiries').set(auth(t)).send({ kind: 'other', body: '개인적인 사정이 있어요' }).expect(201);
    await db.query(`UPDATE users SET custom_type = '야간 간호사', types = '{shift,parent}' WHERE id = $1`, [userId]);
    // 교대 근무 코드 + 이번 주 근무표(#31) — 직접 쓴 코드 이름도 개인 내용(#90 점검)
    const codes = (
      await http()
        .put('/v1/shift-codes')
        .set(auth(t))
        .send({ codes: [{ code: '야', workStartMin: 1380, workEndMin: 450 }] })
        .expect(200)
    ).body.shiftCodes as { id: string }[];
    await http()
      .put('/v1/weeks/current/shifts')
      .set(auth(t))
      .send({ shifts: [{ date: monday, codeId: codes[0].id }] })
      .expect(200);
    const g = (await http().post('/v1/groups').set(auth(t)).send({ name: '혼자 그룹' }).expect(201)).body;
    const gch = (
      await http()
        .post('/v1/challenges')
        .set(auth(t))
        .send({
          name: '가족 상담',
          measure: 'count',
          period: 'week',
          repeats: true,
          target: 1,
          scope: 'group',
          groupId: g.id,
        })
        .expect(201)
    ).body.challenge.id as string;

    await http().delete('/v1/me').set(auth(t)).expect(204);

    const count = async (sql: string) => ((await db.query(sql, [userId])) as [{ n: number }])[0].n;
    expect(await count('SELECT count(*)::int AS n FROM records WHERE user_id = $1')).toBe(0);
    expect(
      await count(
        'SELECT count(*)::int AS n FROM timetable_blocks b JOIN timetables t ON t.id = b.timetable_id WHERE t.user_id = $1',
      ),
    ).toBe(0);
    expect(
      await count(`SELECT count(*)::int AS n FROM timetables WHERE user_id = $1 AND name NOT LIKE '(탈퇴 %'`),
    ).toBe(0);
    expect(await count('SELECT count(*)::int AS n FROM categories WHERE user_id = $1')).toBe(0);
    expect(await count('SELECT count(*)::int AS n FROM week_exceptions WHERE user_id = $1')).toBe(0);
    const [c] = await db.query('SELECT name, archived_at FROM challenges WHERE id = $1', [ch]);
    expect(c.name).toBe('(탈퇴)');
    expect(c.archived_at).not.toBeNull();
    const [q] = await db.query('SELECT body, client, user_agent FROM inquiries WHERE user_id = $1', [userId]);
    expect(q).toEqual({ body: '(탈퇴)', client: null, user_agent: null });
    const [u] = await db.query('SELECT custom_type, types FROM users WHERE id = $1', [userId]);
    expect(u).toEqual({ custom_type: null, types: null });
    expect(await count('SELECT count(*)::int AS n FROM shift_codes WHERE user_id = $1')).toBe(0);
    expect(await count('SELECT count(*)::int AS n FROM week_shifts WHERE user_id = $1')).toBe(0);
    const [gc] = await db.query('SELECT name FROM challenges WHERE id = $1', [gch]);
    expect(gc.name).toBe('(탈퇴)'); // 혼자 그룹이라 닫혀 넘길 사람이 없던 그룹 챌린지
    // 남는 것: 확정 숫자 쪽 행
    expect(await count('SELECT count(*)::int AS n FROM user_weeks WHERE user_id = $1')).toBeGreaterThan(0);
    expect(
      await count(
        'SELECT count(*)::int AS n FROM member_periods p JOIN challenge_members m ON m.id = p.member_id WHERE m.user_id = $1',
      ),
    ).toBeGreaterThan(0);
    // 개인 내용 글자가 DB 어디에도 안 남음(이름이 들어갈 만한 칸들)
    const leftovers = await db.query(
      `SELECT 1 FROM timetable_blocks WHERE label = '병원 치료' UNION ALL SELECT 1 FROM challenges WHERE name = '우울증 일기'
       UNION ALL SELECT 1 FROM inquiries WHERE body LIKE '%사정%' UNION ALL SELECT 1 FROM week_exceptions WHERE label = '상담'`,
    );
    expect(leftovers).toEqual([]);

    // 확정 크론은 탈퇴한 사람을 건너뜀 — 기록을 지운 뒤 0 으로 확정하지 않게(확정 안 된 기간은 숫자 없이 남음)
    // 이번 주 행은 원래 확정 대상이 아니라, 2주 전으로 옮겨 '마감 지난 확정 전 기간'을 만든다
    await db.query(`UPDATE user_weeks SET week_start = week_start - 14 WHERE user_id = $1`, [userId]);
    await db.query(
      `UPDATE member_periods SET period_start = period_start - 14, period_end = period_end - 14
        WHERE member_id IN (SELECT id FROM challenge_members WHERE user_id = $1) AND period_end - period_start = 6`,
      [userId],
    );
    await http()
      .post('/v1/internal/periods/finalize')
      .set('X-Cron-Secret', process.env.CRON_SECRET ?? 'e2e-cron-secret')
      .expect(200);
    expect(
      await count('SELECT count(*)::int AS n FROM user_weeks WHERE user_id = $1 AND finalized_at IS NOT NULL'),
    ).toBe(0);
    expect(
      await count(
        'SELECT count(*)::int AS n FROM member_periods p JOIN challenge_members m ON m.id = p.member_id WHERE m.user_id = $1 AND p.finalized_at IS NOT NULL',
      ),
    ).toBe(0);
  });
});
