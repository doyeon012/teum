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

type Top = { id: string; name: string; hidden: boolean; children: { id: string; name: string; hidden: boolean }[] };

// 카테고리 대·소분류(#17). 로그인은 파일당 10회 아래로.
describe('/v1/categories', () => {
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
  let alice: string;
  let bob: string;
  const list = (t: string, qs = '') => http().get(`/v1/categories${qs}`).set('Authorization', `Bearer ${t}`);
  const create = (t: string, body: object) => http().post('/v1/categories').set('Authorization', `Bearer ${t}`).send(body);
  const patch = (t: string, id: string, body: object) =>
    http().patch(`/v1/categories/${id}`).set('Authorization', `Bearer ${t}`).send(body);
  const topOf = async (t: string, name: string) =>
    ((await list(t).expect(200)).body.categories as Top[]).find((c) => c.name === name)!;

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
    alice = await tokenOf('alice');
    bob = await tokenOf('bob');
  });

  afterAll(async () => {
    await app.close();
  });

  it('가입하면 기본 대분류 11개가 순서대로, 소분류는 없음', async () => {
    const res = await list(alice).expect(200);
    const names = (res.body.categories as Top[]).map((c) => c.name);
    expect(names).toEqual(['자기계발', '커리어', '운동', '건강', '신앙', '가족', '관계', '취미', '생활', '재테크', '쉼']);
    expect((res.body.categories as Top[]).every((c) => c.children.length === 0 && !c.hidden)).toBe(true);
    // 같은 사람이 다시 로그인해도 11개 그대로(멱등)
    await tokenOf('alice');
    expect((await list(alice).expect(200)).body.categories).toHaveLength(11);
  });

  it('소분류 추가: 만든 순서, 같은 이름 409 CATEGORY_TAKEN, 다른 대분류엔 같은 이름 OK, 앞뒤 공백 정리', async () => {
    const career = await topOf(alice, '커리어');
    const a = await create(alice, { parentId: career.id, name: ' IT 공부 ' }).expect(201);
    expect(a.body).toMatchObject({ name: 'IT 공부', hidden: false });
    await create(alice, { parentId: career.id, name: '이직 서류' }).expect(201);
    const dup = await create(alice, { parentId: career.id, name: 'IT 공부' }).expect(409);
    expect(dup.body.error.code).toBe('CATEGORY_TAKEN');
    const hobby = await topOf(alice, '취미');
    await create(alice, { parentId: hobby.id, name: 'IT 공부' }).expect(201);
    expect((await topOf(alice, '커리어')).children.map((c) => c.name)).toEqual(['IT 공부', '이직 서류']);
    await create(alice, { parentId: career.id, name: '' }).expect(400);
    await create(alice, { parentId: career.id, name: 'x'.repeat(21) }).expect(400);
  });

  it('남의 대분류·소분류 밑에는 못 붙임(404), 소분류 밑에 소분류도 안 됨', async () => {
    const aliceCareer = await topOf(alice, '커리어');
    const r = await create(bob, { parentId: aliceCareer.id, name: '몰래' }).expect(404);
    expect(r.body.error.code).toBe('NOT_FOUND');
    await create(bob, { parentId: '00000000-0000-4000-8000-000000000000', name: 'x' }).expect(404);
    // 소분류 밑에 소분류: 복합 FK 는 통과하므로 서비스가 막는다
    const sub = aliceCareer.children[0]!;
    await create(alice, { parentId: sub.id, name: '3단계' }).expect(400);
    expect((await list(bob).expect(200)).body.categories).toHaveLength(11);
  });

  it('이름 바꾸기(소분류만)·숨기기, 숨긴 건 includeHidden 일 때만, 남의 것 404', async () => {
    const career = await topOf(alice, '커리어');
    const sub = career.children.find((c) => c.name === 'IT 공부')!;
    await patch(alice, sub.id, { name: '공부' }).expect(200);
    const r = await patch(alice, sub.id, { name: '이직 서류' }).expect(409);
    expect(r.body.error.code).toBe('CATEGORY_TAKEN');
    await patch(alice, career.id, { name: '일' }).expect(400); // 대분류 이름은 못 바꿈
    await patch(alice, sub.id, {}).expect(400);
    await patch(bob, sub.id, { hidden: true }).expect(404);

    await patch(alice, sub.id, { hidden: true }).expect(200);
    expect((await topOf(alice, '커리어')).children.map((c) => c.name)).toEqual(['이직 서류']);
    const all = ((await list(alice, '?includeHidden=true').expect(200)).body.categories as Top[]).find((c) => c.name === '커리어')!;
    expect(all.children.map((c) => [c.name, c.hidden])).toEqual([
      ['공부', true],
      ['이직 서류', false],
    ]);

    // 대분류 숨기면 목록에서 통째로 빠지고, 풀면 돌아온다
    await patch(alice, career.id, { hidden: true }).expect(200);
    expect((await list(alice).expect(200)).body.categories).toHaveLength(10);
    await patch(alice, career.id, { hidden: false }).expect(200);
    expect((await list(alice).expect(200)).body.categories).toHaveLength(11);
  });

  it('마이그레이션 전에 가입한 사람도 11개 (채우기 SQL 과 같은 식)', async () => {
    const [{ id }] = await db.query(`INSERT INTO users (google_sub, nickname) VALUES ('old', '옛사람') RETURNING id`);
    await db.query(`INSERT INTO categories (user_id, name, sort) SELECT $1, '커리어', 1 ON CONFLICT DO NOTHING`, [id]);
    await db.query(`INSERT INTO categories (user_id, name, sort) SELECT $1, '커리어', 1 ON CONFLICT DO NOTHING`, [id]); // 두 번 돌아도 한 개
    const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM categories WHERE user_id = $1`, [id]);
    expect(n).toBe(1);
    const old = await tokenOf('old'); // 기존 행으로 로그인해도 빠진 대분류를 채운다(멱등) — 있던 '커리어' 는 그대로 1개
    const names = ((await list(old).expect(200)).body.categories as Top[]).map((c) => c.name);
    expect(names).toHaveLength(11);
    expect(names.filter((n) => n === '커리어')).toHaveLength(1);
  });
});
