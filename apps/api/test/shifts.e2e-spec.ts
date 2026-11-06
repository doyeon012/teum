import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { addDays, kstWeekStart } from './../src/common/kst.js';
import { computeGap } from './../src/weeks/gap.js';
import { shiftExceptions } from './../src/weeks/shifts.js';
import { setupApp } from './../src/setup.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };
const CODES = [
  { code: 'D', workStartMin: 420, workEndMin: 930 },
  { code: 'E', workStartMin: 900, workEndMin: 1410 },
  { code: 'N', workStartMin: 1380, workEndMin: 450, sleepStartMin: 480, sleepEndMin: 900, sleepDayOffset: 1 },
  { code: 'OFF' },
];

// 교대 근무 코드 + 근무표(#31) — 끝 기준: 간호사 지은의 한 주를 코드 7개로 넣으면 틈이 계산된다.
describe('PUT /v1/shift-codes · PUT /v1/weeks/{week}/shifts', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  let jieun: string;
  let other: string;
  const auth = (t = jieun) => ({ Authorization: `Bearer ${t}` });
  const cur = kstWeekStart(new Date());
  let codes: { id: string; code: string }[] = [];
  const id = (c: string) => codes.find((x) => x.code === c)!.id;
  const putShifts = (list: object[], week = 'current', t = jieun) =>
    http().put(`/v1/weeks/${week}/shifts`).set(auth(t)).send({ shifts: list });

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
    jieun = (await http().post('/v1/auth/google').send({ idToken: 'google:jieun' }).expect(200)).body.token as string;
    other = (await http().post('/v1/auth/google').send({ idToken: 'google:other' }).expect(200)).body.token as string;
    for (const t of [jieun, other])
      await http()
        .post('/v1/timetables')
        .set(auth(t))
        .send({ blocks: [SLEEP] })
        .expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  it('코드 D/E/N/OFF 를 저장하면 시간표 목록에 같이 온다(순서 그대로, 밤 근무는 다음 날 끝)', async () => {
    codes = (await http().put('/v1/shift-codes').set(auth()).send({ codes: CODES }).expect(200)).body.shiftCodes;
    expect(codes.map((c) => c.code)).toEqual(['D', 'E', 'N', 'OFF']);
    const list = (await http().get('/v1/timetables').set(auth()).expect(200)).body;
    expect(list.shiftCodes.find((c: { code: string }) => c.code === 'N')).toMatchObject({
      workStartMin: 1380,
      workEndMin: 450,
      sleepDayOffset: 1,
    });
    const [{ next }] = (await db.query(`SELECT work_ends_next_day AS next FROM shift_codes WHERE code = 'N'`)) as [
      { next: boolean },
    ];
    expect(next).toBe(true);
    await http()
      .put('/v1/shift-codes')
      .set(auth())
      .send({ codes: [{ code: 'D' }, { code: 'D' }] })
      .expect(400); // 같은 코드
    await http()
      .put('/v1/shift-codes')
      .set(auth())
      .send({ codes: [{ code: 'D', workStartMin: 420 }] })
      .expect(400); // 끝 없음
    await http()
      .put('/v1/shift-codes')
      .set(auth())
      .send({ codes: [{ code: 'TOOLONG' }] })
      .expect(400);
  });

  it('지은의 한 주(D D E E OFF N N)를 코드 7개로 넣으면 틈이 그만큼 계산된다', async () => {
    const before = (await http().get('/v1/weeks/current').set(auth()).expect(200)).body;
    const week = ['D', 'D', 'E', 'E', 'OFF', 'N', 'N'];
    const after = (await putShifts(week.map((c, i) => ({ date: addDays(cur, i), codeId: id(c) }))).expect(200)).body;
    expect(after.shifts.map((s: { code: string }) => s.code)).toEqual(week);
    // 같은 순수 함수로 기대값 — 계산은 서버 한 곳(weeks/gap.ts + shifts.ts)
    const defs = Object.fromEntries(
      CODES.map((c) => [
        c.code,
        {
          workStartMin: c.workStartMin ?? null,
          workEndMin: c.workEndMin ?? null,
          sleepStartMin: c.sleepStartMin ?? null,
          sleepEndMin: c.sleepEndMin ?? null,
          sleepDayOffset: c.sleepDayOffset ?? 0,
        },
      ]),
    );
    const expected = computeGap(
      [SLEEP] as never,
      false,
      shiftExceptions(
        week.map((c, i) => ({ date: addDays(cur, i), code: defs[c] })),
        cur,
      ),
    );
    expect(after.gap.gapMinutes).toBe(expected.gapMinutes);
    expect(after.gap.gapMinutes).toBeLessThan(before.gap.gapMinutes);
    expect(after.plainGapMinutes).toBe(after.gap.gapMinutes); // 근무표는 '예외'가 아니라 기준 — 목표 조정(#33)이 근무표만으로 '틈이 줄었어요'를 묻지 않게
    const [row] = (await db.query(
      'SELECT gap_minutes FROM user_weeks WHERE week_start = $1 AND user_id = (SELECT id FROM users WHERE google_sub = $2)',
      [cur, 'jieun'],
    )) as {
      gap_minutes: number;
    }[];
    expect(row!.gap_minutes).toBe(after.gap.gapMinutes); // 순위·확정이 읽는 저장값도
  });

  it('하루 두 코드·그 주 밖·남의 코드·다음 주는 막고, 확정된 주는 409', async () => {
    await putShifts([
      { date: cur, codeId: id('D') },
      { date: cur, codeId: id('E') },
    ]).expect(400);
    await putShifts([{ date: addDays(cur, 7), codeId: id('D') }]).expect(400);
    const theirs = (
      await http()
        .put('/v1/shift-codes')
        .set(auth(other))
        .send({ codes: [{ code: 'D', workStartMin: 420, workEndMin: 930 }] })
        .expect(200)
    ).body.shiftCodes[0].id;
    await putShifts([{ date: cur, codeId: theirs }]).expect(404);
    await putShifts([], addDays(cur, 7)).expect(400);
    await putShifts([], addDays(cur, -7)).expect(400);
  });

  it('근무표가 가리키는 코드를 빼면 지우지 않고 보관 — 이번 주 근무표·틈은 그대로, 목록에서만 빠짐', async () => {
    const before = (await http().get('/v1/weeks/current').set(auth()).expect(200)).body;
    const keep = codes
      .filter((c) => c.code !== 'N')
      .map((c) => ({ ...CODES.find((x) => x.code === c.code)!, id: c.id }));
    const left = (await http().put('/v1/shift-codes').set(auth()).send({ codes: keep }).expect(200)).body.shiftCodes;
    expect(left.map((c: { code: string }) => c.code)).toEqual(['D', 'E', 'OFF']);
    const [{ archived }] = (await db.query(
      `SELECT archived_at IS NOT NULL AS archived FROM shift_codes WHERE id = $1`,
      [id('N')],
    )) as [{ archived: boolean }];
    expect(archived).toBe(true);
    const after = (await http().get('/v1/weeks/current').set(auth()).expect(200)).body;
    expect(after.gap.gapMinutes).toBe(before.gap.gapMinutes);
    expect(after.shifts.filter((s: { code: string }) => s.code === 'N')).toHaveLength(2);
    await putShifts([{ date: cur, codeId: id('N') }]).expect(404); // 보관된 코드는 새로 못 씀
    // 근무표를 비우면 시간표대로
    const cleared = (await putShifts([]).expect(200)).body;
    expect(cleared.shifts).toEqual([]);
    await db.query('UPDATE user_weeks SET finalized_at = now() WHERE week_start = $1', [cur]);
    expect((await putShifts([]).expect(409)).body.error.code).toBe('PERIOD_FINALIZED');
  });

  it('일요일 밤 근무를 넣으면 이미 만든 다음 주 행의 저장 틈도 바로 줄어든다(월요일로 넘어온 몫, #124)', async () => {
    const next = addDays(cur, 7);
    await http().put('/v1/shift-codes').set(auth(other)).send({ codes: CODES }).expect(200);
    const mine = (await http().get('/v1/timetables').set(auth(other)).expect(200)).body.shiftCodes as {
      id: string;
      code: string;
    }[];
    await http().get(`/v1/weeks/${next}`).set(auth(other)).expect(200); // '다음 주 틈 보기'로 행이 생김
    const gapOf = async () =>
      (
        (await db.query(
          `SELECT gap_minutes FROM user_weeks w JOIN users u ON u.id = w.user_id WHERE u.google_sub = 'other' AND w.week_start = $1`,
          [next],
        )) as { gap_minutes: number }[]
      )[0].gap_minutes;
    const before = await gapOf();
    const N = mine.find((c) => c.code === 'N')!.id;
    await putShifts([{ date: addDays(cur, 6), codeId: N }], 'current', other).expect(200); // 이번 주 일요일 N
    expect(await gapOf()).toBeLessThan(before); // 월 00:00–07:30 근무 + 08:00–15:00 잠
  });
});
