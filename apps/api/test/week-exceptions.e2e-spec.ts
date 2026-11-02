import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { setupApp } from './../src/setup.js';
import { addDays, kstWeekStart } from './../src/common/kst.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };

// 이번 주만 다른 일정(#30) — PUT /v1/weeks/{week}/exceptions. 로그인은 파일당 10회 아래로.
describe('PUT /v1/weeks/{week}/exceptions', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  let gina: string;
  const auth = () => ({ Authorization: `Bearer ${gina}` });
  const thisWeek = kstWeekStart(new Date());
  const put = (week: string, exceptions: object[]) => http().put(`/v1/weeks/${week}/exceptions`).set(auth()).send({ exceptions });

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
    gina = (await http().post('/v1/auth/google').send({ idToken: 'google:gina' }).expect(200)).body.token as string;
    await http().post('/v1/timetables').set(auth()).send({ blocks: [SLEEP] }).expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  it('바빠요를 넣으면 그 주 틈·저장값·오늘 구간이 줄고, 빈 배열이면 원래대로', async () => {
    const before = (await http().get('/v1/weeks/current').set(auth()).expect(200)).body;
    expect(before.exceptions).toEqual([]);
    const thu = addDays(thisWeek, 3);
    const after = (await put('current', [{ date: thu, startMin: 19 * 60, endMin: 22 * 60, label: '야근', removes: false }]).expect(200)).body;
    expect(before.gap.gapMinutes - after.gap.gapMinutes).toBe(180);
    expect(after.exceptions).toEqual([{ date: thu, startMin: 1140, endMin: 1320, label: '야근', removes: false }]);
    const [row] = (await db.query(`SELECT gap_minutes FROM user_weeks WHERE week_start = $1`, [thisWeek])) as { gap_minutes: number }[];
    expect(row!.gap_minutes).toBe(after.gap.gapMinutes); // 확정 크론·순위가 읽는 저장값도
    const cleared = (await put('current', []).expect(200)).body;
    expect(cleared.gap.gapMinutes).toBe(before.gap.gapMinutes);
  });

  it('다음 주·그 주 밖 날짜·없는 날짜·끝이 앞·빈 이름(공백만)이면 400', async () => {
    const next = addDays(thisWeek, 7);
    await put(next, []).expect(400);
    await put('current', [{ date: '2026-02-30', startMin: 600, endMin: 700, label: 'x', removes: false }]).expect(400);
    await put('current', [{ date: thisWeek, startMin: 600, endMin: 700, label: '   ', removes: false }]).expect(400);
    await put('current', [{ date: next, startMin: 600, endMin: 700, label: 'x', removes: false }]).expect(400);
    await put('current', [{ date: thisWeek, startMin: 700, endMin: 600, label: 'x', removes: false }]).expect(400);
    await put('current', [{ date: thisWeek, startMin: 600, endMin: 700, label: '', removes: false }]).expect(400);
  });

  it('확정된 주는 409 PERIOD_FINALIZED', async () => {
    await db.query(`UPDATE user_weeks SET finalized_at = now() WHERE week_start = $1`, [thisWeek]);
    const r = await put('current', []).expect(409);
    expect(r.body.error.code).toBe('PERIOD_FINALIZED');
  });
});
