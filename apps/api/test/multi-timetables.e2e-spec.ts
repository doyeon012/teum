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

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };
const CLASS = [0, 1, 2, 3, 4].map((d) => ({ weekday: d, startMin: 9 * 60, endMin: 15 * 60, kind: 'fixed', label: '수업' }));

// 시간표 여러 개(#32) — 학기·방학을 저장하고, 기본을 바꾸고, 이번 주에 쓸 것을 바꾼다(PUT /v1/weeks/{week}/timetable).
describe('시간표 여러 개 · PUT /v1/weeks/{week}/timetable', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  let gina: string;
  let hank: string;
  const auth = (t = gina) => ({ Authorization: `Bearer ${t}` });
  const cur = kstWeekStart(new Date());
  const ids: Record<string, string> = {};
  const useWeek = (id: string, week = 'current', t = gina) => http().put(`/v1/weeks/${week}/timetable`).set(auth(t)).send({ timetableId: id });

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
    hank = (await http().post('/v1/auth/google').send({ idToken: 'google:hank' }).expect(200)).body.token as string;
    ids.term = (await http().post('/v1/timetables').set(auth()).send({ name: '학기', blocks: [SLEEP, ...CLASS] }).expect(201)).body.id;
    ids.hank = (await http().post('/v1/timetables').set(auth(hank)).send({ blocks: [SLEEP] }).expect(201)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('두 번째 시간표는 기본이 아니고, 기본을 바꾸면 하나만 기본', async () => {
    const vac = (await http().post('/v1/timetables').set(auth()).send({ name: '방학', blocks: [SLEEP] }).expect(201)).body;
    ids.vac = vac.id;
    expect(vac.isDefault).toBe(false);
    await http().put(`/v1/timetables/${ids.vac}`).set(auth()).send({ isDefault: true }).expect(200);
    const list = (await http().get('/v1/timetables').set(auth()).expect(200)).body.timetables as { id: string; name: string; isDefault: boolean }[];
    expect(list.map((t) => [t.name, t.isDefault]).sort()).toEqual([
      ['방학', true],
      ['학기', false],
    ]);
    await http().put(`/v1/timetables/${ids.term}`).set(auth()).send({ isDefault: true }).expect(200); // 되돌림
  });

  it('이번 주 시간표를 바꾸면 그 주 틈·저장값이 바뀌고 기본은 그대로', async () => {
    const before = (await http().get('/v1/weeks/current').set(auth()).expect(200)).body;
    expect(before).toMatchObject({ timetableId: ids.term, timetableName: '학기' });
    const after = (await useWeek(ids.vac).expect(200)).body;
    expect(after).toMatchObject({ timetableId: ids.vac, timetableName: '방학' });
    expect(after.gap.gapMinutes).toBeGreaterThan(before.gap.gapMinutes); // 수업이 빠진 만큼
    const [row] = (await db.query('SELECT gap_minutes FROM user_weeks WHERE week_start = $1 AND timetable_id = $2', [cur, ids.vac])) as { gap_minutes: number }[];
    expect(row!.gap_minutes).toBe(after.gap.gapMinutes);
    const list = (await http().get('/v1/timetables').set(auth()).expect(200)).body.timetables as { id: string; isDefault: boolean }[];
    expect(list.find((t) => t.isDefault)!.id).toBe(ids.term);
  });

  it('남의·보관된 시간표는 404, 이번 주 아니면 400, 확정된 주는 409', async () => {
    await useWeek(ids.hank).expect(404);
    const extra = (await http().post('/v1/timetables').set(auth()).send({ name: '시험', blocks: [SLEEP] }).expect(201)).body.id as string;
    await http().delete(`/v1/timetables/${extra}`).set(auth()).expect(204);
    await useWeek(extra).expect(404);
    await useWeek(ids.term, addDays(cur, 7)).expect(400);
    await useWeek(ids.term, addDays(cur, -7)).expect(400);
    await http().put('/v1/weeks/current/timetable').set(auth()).send({ timetableId: 'nope' }).expect(400);
    await db.query('UPDATE user_weeks SET finalized_at = now() WHERE week_start = $1', [cur]);
    const r = await useWeek(ids.term).expect(409);
    expect(r.body.error.code).toBe('PERIOD_FINALIZED');
  });
});
