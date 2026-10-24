import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { nowSec, TokenService } from './../src/auth/token.service.js';
import { setupApp } from './../src/setup.js';
import { User } from './../src/users/user.entity.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

// 잠 23:30~07:00(자정 넘김 1행) + 월요일 근무
const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };
const WORK = { weekday: 0, startMin: 540, endMin: 1080, kind: 'fixed', label: '근무' };

describe('/v1/timetables (기본 시간표 입력)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  // 로그인 API 는 IP 당 1분 10회로 막혀 있어서(auth.controller) 사람을 많이 만드는 이 파일은 DB 에 직접 넣고 토큰을 발급한다.
  // 첫 사람만 실제 로그인으로 만들어 그 흐름이 살아 있는지 같이 본다.
  const tokenOf = async (sub: string) => {
    if (sub === 'tt-1')
      return (
        await http()
          .post('/v1/auth/google')
          .send({ idToken: `google:${sub}` })
          .expect(200)
      ).body.token as string;
    const users = app.get<DataSource>(getDataSourceToken()).getRepository(User);
    const u = await users.save(users.create({ googleSub: sub, nickname: `틈러${sub}`, types: ['worker'] }));
    return app.get(TokenService).sign(u.id, u.tokenVersion, nowSec());
  };
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useClass(FakeGoogle)
      .compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    await app.get<DataSource>(getDataSourceToken()).query('TRUNCATE users CASCADE');
  });

  afterAll(async () => {
    await app.close();
  });

  it('첫 시간표 = 기본, 이름 기본값 "평소", 자정 넘는 잠은 1행 그대로', async () => {
    const t = await tokenOf('tt-1');
    const res = await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [WORK, SLEEP] })
      .expect(201);
    expect(res.body).toMatchObject({ name: '평소', isDefault: true });
    expect(res.body.blocks).toHaveLength(2);
    expect(res.body.blocks[1]).toMatchObject(SLEEP);

    const list = await http().get('/v1/timetables').set(auth(t)).expect(200);
    expect(list.body.timetables).toHaveLength(1);
    expect(list.body.timetables[0].blocks.map((b: { label: string }) => b.label)).toEqual(['근무', '잠']);
  });

  it('끝이 시작보다 앞이거나 24시간 넘으면 400, 모르는 kind 도 400', async () => {
    const t = await tokenOf('tt-2');
    const bad = await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [{ ...WORK, endMin: 500 }] })
      .expect(400);
    expect(bad.body.error).toMatchObject({ code: 'VALIDATION', details: { index: 0 } });
    await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [{ ...SLEEP, startMin: 0, endMin: 1441 }] })
      .expect(400);
    await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [{ ...WORK, kind: 'gym' }] })
      .expect(400);
  });

  it('PUT: 블록이 바뀌면 새 id + 옛 행 보관, 이름만 바꾸면 같은 id', async () => {
    const t = await tokenOf('tt-3');
    const a = await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [WORK] })
      .expect(201);

    const renamed = await http().put(`/v1/timetables/${a.body.id}`).set(auth(t)).send({ name: '학기' }).expect(200);
    expect(renamed.body).toMatchObject({ id: a.body.id, name: '학기' });

    // 순서만 다른 같은 블록은 바뀐 게 아니다
    const same = await http()
      .put(`/v1/timetables/${a.body.id}`)
      .set(auth(t))
      .send({ blocks: [WORK] })
      .expect(200);
    expect(same.body.id).toBe(a.body.id);

    const changed = await http()
      .put(`/v1/timetables/${a.body.id}`)
      .set(auth(t))
      .send({ blocks: [WORK, SLEEP] })
      .expect(200);
    expect(changed.body.id).not.toBe(a.body.id);
    expect(changed.body).toMatchObject({ name: '학기', isDefault: true });

    const list = await http().get('/v1/timetables').set(auth(t)).expect(200);
    expect(list.body.timetables.map((x: { id: string }) => x.id)).toEqual([changed.body.id]);
    await http().put(`/v1/timetables/${a.body.id}`).set(auth(t)).send({ name: 'x' }).expect(404);
  });

  it('DELETE: 기본은 409 DEFAULT_TIMETABLE, 기본이 아니면 지워짐', async () => {
    const t = await tokenOf('tt-4');
    const a = await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [WORK] })
      .expect(201);
    const b = await http().post('/v1/timetables').set(auth(t)).send({ name: '방학', blocks: [] }).expect(201);
    expect(b.body.isDefault).toBe(false);

    const no = await http().delete(`/v1/timetables/${a.body.id}`).set(auth(t)).expect(409);
    expect(no.body.error.code).toBe('DEFAULT_TIMETABLE');
    await http().delete(`/v1/timetables/${b.body.id}`).set(auth(t)).expect(204);
  });

  it('DELETE: 하나뿐인 기본 시간표는 지울 수 있다 → 목록 비고, 다음 POST 가 다시 기본 (설정 18번 지우기)', async () => {
    const t = await tokenOf('tt-4b');
    const a = await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [WORK] })
      .expect(201);
    await http().delete(`/v1/timetables/${a.body.id}`).set(auth(t)).expect(204);
    const list = await http().get('/v1/timetables').set(auth(t)).expect(200);
    expect(list.body.timetables).toEqual([]);
    const b = await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [WORK] })
      .expect(201);
    expect(b.body.isDefault).toBe(true);
  });

  it('기본 바꾸기: 다른 것을 기본으로 하면 원래 기본이 풀린다', async () => {
    const t = await tokenOf('tt-5');
    const a = await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [WORK] })
      .expect(201);
    const b = await http().post('/v1/timetables').set(auth(t)).send({ name: '방학', blocks: [] }).expect(201);
    await http().put(`/v1/timetables/${b.body.id}`).set(auth(t)).send({ isDefault: true }).expect(200);
    const list = await http().get('/v1/timetables').set(auth(t)).expect(200);
    const byId = Object.fromEntries(
      list.body.timetables.map((x: { id: string; isDefault: boolean }) => [x.id, x.isDefault]),
    );
    expect(byId).toEqual({ [a.body.id]: false, [b.body.id]: true });
  });

  it('첫 시간표를 동시에 3번 만들어도 기본은 하나, 500 없음 (두 번 탭 · 두 기기)', async () => {
    const t = await tokenOf('tt-8');
    const codes = await Promise.all(
      [1, 2, 3].map(
        async () =>
          (
            await http()
              .post('/v1/timetables')
              .set(auth(t))
              .send({ blocks: [WORK] })
          ).status,
      ),
    );
    expect(codes).toEqual([201, 201, 201]);
    const list = await http().get('/v1/timetables').set(auth(t)).expect(200);
    expect(list.body.timetables.filter((x: { isDefault: boolean }) => x.isDefault)).toHaveLength(1);
  });

  it('기본으로 바꾼 시간표는 지울 수 없다 (바꾼 뒤 지우기 → 409)', async () => {
    const t = await tokenOf('tt-9');
    await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [WORK] })
      .expect(201);
    const b = await http().post('/v1/timetables').set(auth(t)).send({ name: '방학', blocks: [] }).expect(201);
    await http().put(`/v1/timetables/${b.body.id}`).set(auth(t)).send({ isDefault: true }).expect(200);
    const no = await http().delete(`/v1/timetables/${b.body.id}`).set(auth(t)).expect(409);
    expect(no.body.error.code).toBe('DEFAULT_TIMETABLE');
  });

  it('이름에 줄바꿈은 400, 이름에 | 가 있어도 바뀐 블록은 새 행', async () => {
    const t = await tokenOf('tt-10');
    await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [{ ...WORK, label: '근\n무' }] })
      .expect(400);
    const a = await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [{ ...WORK, label: 'A|B' }] })
      .expect(201);
    const b = await http()
      .put(`/v1/timetables/${a.body.id}`)
      .set(auth(t))
      .send({ blocks: [{ ...WORK, label: 'A|C' }] })
      .expect(200);
    expect(b.body.id).not.toBe(a.body.id);
  });

  it('입력 경계: 요일 7 · 시작 1440 · 끝 2881 · 블록 201개 · 빈 이름 · 모르는 칸 → 400, 앞뒤 공백은 잘라서 저장', async () => {
    const t = await tokenOf('tt-11');
    const post = (body: object) => http().post('/v1/timetables').set(auth(t)).send(body);
    await post({ blocks: [{ ...WORK, weekday: 7 }] }).expect(400);
    await post({ blocks: [{ ...WORK, startMin: 1440, endMin: 1500 }] }).expect(400);
    await post({ blocks: [{ ...SLEEP, startMin: 1439, endMin: 2881 }] }).expect(400);
    await post({ blocks: Array.from({ length: 201 }, () => WORK) }).expect(400);
    await post({ blocks: [{ ...WORK, label: '   ' }] }).expect(400);
    await post({ blocks: [{ ...WORK, color: 'red' }] }).expect(400);
    await post({ blocks: [] })
      .set('Content-Type', 'application/json')
      .expect(201)
      .then(async (r) => {
        await http().delete(`/v1/timetables/${r.body.id}`).set(auth(t)).expect(204); // 하나뿐이라 지워짐, 다음 케이스는 다른 사람
      });
    const ok = await http()
      .post('/v1/timetables')
      .set(auth(await tokenOf('tt-12')))
      .send({ name: '  학기  ', blocks: [{ ...WORK, label: '  근무  ' }] })
      .expect(201);
    expect(ok.body.name).toBe('학기');
    expect(ok.body.blocks[0].label).toBe('근무');
  });

  it('같은 시간표를 두 기기에서 동시에 고치면 하나만 새 행이 되고 다른 하나는 404', async () => {
    const t = await tokenOf('tt-13');
    const a = await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [WORK] })
      .expect(201);
    const [r1, r2] = await Promise.all([
      http()
        .put(`/v1/timetables/${a.body.id}`)
        .set(auth(t))
        .send({ blocks: [{ ...WORK, endMin: 1020 }] }),
      http()
        .put(`/v1/timetables/${a.body.id}`)
        .set(auth(t))
        .send({ blocks: [{ ...WORK, endMin: 1140 }] }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 404]);
    const list = await http().get('/v1/timetables').set(auth(t)).expect(200);
    expect(list.body.timetables).toHaveLength(1);
    expect(list.body.timetables[0].isDefault).toBe(true);
  });

  it('보관된 옛 id 로 고치기·지우기는 404 (저장 후 다시 누른 화면), 잘못된 id 형식은 400', async () => {
    const t = await tokenOf('tt-14');
    const a = await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [WORK] })
      .expect(201);
    const b = await http()
      .put(`/v1/timetables/${a.body.id}`)
      .set(auth(t))
      .send({ blocks: [WORK, SLEEP] })
      .expect(200);
    await http()
      .put(`/v1/timetables/${a.body.id}`)
      .set(auth(t))
      .send({ blocks: [WORK] })
      .expect(404);
    await http().delete(`/v1/timetables/${a.body.id}`).set(auth(t)).expect(404);
    await http()
      .put(`/v1/timetables/${b.body.id}`)
      .set(auth(t))
      .send({ blocks: [WORK] })
      .expect(200);
    await http().put('/v1/timetables/not-a-uuid').set(auth(t)).send({ name: 'x' }).expect(400);
  });

  it('기본 끄기(isDefault=false)는 400 — 다른 시간표를 기본으로 해야 한다', async () => {
    const t = await tokenOf('tt-15');
    const a = await http()
      .post('/v1/timetables')
      .set(auth(t))
      .send({ blocks: [WORK] })
      .expect(201);
    await http().put(`/v1/timetables/${a.body.id}`).set(auth(t)).send({ isDefault: false }).expect(400);
  });

  it('남의 시간표는 404, 토큰 없이는 401', async () => {
    const owner = await tokenOf('tt-6');
    const other = await tokenOf('tt-7');
    const a = await http()
      .post('/v1/timetables')
      .set(auth(owner))
      .send({ blocks: [WORK] })
      .expect(201);
    await http().put(`/v1/timetables/${a.body.id}`).set(auth(other)).send({ name: 'x' }).expect(404);
    const list = await http().get('/v1/timetables').set(auth(other)).expect(200);
    expect(list.body.timetables).toEqual([]);
    await http().get('/v1/timetables').expect(401);
  });
});
