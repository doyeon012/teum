import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { nowSec, TokenService } from './../src/auth/token.service.js';
import { setupApp } from './../src/setup.js';
import { User } from './../src/users/user.entity.js';

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };
const WORK = { weekday: 0, startMin: 540, endMin: 1080, kind: 'fixed', label: '근무' };
const COMMUTE = { weekday: 0, startMin: 480, endMin: 540, kind: 'commute', label: '출퇴근' };

describe('/v1/weeks/preview (틈 계산 엔진)', () => {
  let app: INestApplication;
  let token: string;
  const http = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    const ds = app.get<DataSource>(getDataSourceToken());
    await ds.query('TRUNCATE users CASCADE');
    const users = ds.getRepository(User);
    const saved = await users.save(users.create({ googleSub: 'wk-1', nickname: '틈러wk', types: ['worker'] }));
    const u = await users.findOneByOrFail({ id: saved.id }); // DB 기본값(token_version 등)까지 읽어서
    token = await app.get(TokenService).sign(u.id, u.tokenVersion, nowSec());
  });

  afterAll(async () => {
    await app.close();
  });

  it('로그인 없이는 401', async () => {
    await http().post('/v1/weeks/preview').send({ blocks: [], mealsAsGap: false }).expect(401);
  });

  it('잠 + 월요일 근무 → 틈 = 일주일 − 잠 − 근무, 출퇴근은 틈이고 묶음만', async () => {
    const res = await http()
      .post('/v1/weeks/preview')
      .set(auth())
      .send({ blocks: [SLEEP, WORK, COMMUTE], mealsAsGap: false })
      .expect(200);
    expect(res.body.awakeMinutes).toBe(7 * 1440 - 450);
    expect(res.body.gapMinutes).toBe(7 * 1440 - 450 - 540);
    expect(res.body.bundles.commute).toBe(60);
    expect(res.body.days[0]).toBe(1440 - 540 - 420); // 월: 00–07 잠(일요일 밤), 09–18 근무
    expect(res.body.pieces.slice(0, 2)).toEqual([
      { weekday: 0, startMin: 420, endMin: 480, bundle: 'other' },
      { weekday: 0, startMin: 480, endMin: 540, bundle: 'commute' },
    ]);
  });

  it('저장하지 않는다', async () => {
    await http()
      .post('/v1/weeks/preview')
      .set(auth())
      .send({ blocks: [SLEEP], mealsAsGap: true })
      .expect(200);
    const res = await http().get('/v1/timetables').set(auth()).expect(200);
    expect(res.body.timetables).toEqual([]);
  });

  it('칸 검사는 시간표와 같다(끝 ≤ 시작은 400, 모르는 kind 는 400)', async () => {
    await http()
      .post('/v1/weeks/preview')
      .set(auth())
      .send({ blocks: [{ ...WORK, endMin: 540 }], mealsAsGap: false })
      .expect(400);
    await http()
      .post('/v1/weeks/preview')
      .set(auth())
      .send({ blocks: [{ ...WORK, kind: 'nap' }], mealsAsGap: false })
      .expect(400);
  });

  it('commute 블록은 시간표에 저장된다', async () => {
    const res = await http()
      .post('/v1/timetables')
      .set(auth())
      .send({ blocks: [SLEEP, COMMUTE] })
      .expect(201);
    expect(res.body.blocks.map((b: { kind: string }) => b.kind).sort()).toEqual(['commute', 'sleep']);
  });
});
