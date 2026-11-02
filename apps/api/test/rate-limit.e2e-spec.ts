import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { setupApp } from './../src/setup.js';

describe('요청 횟수 제한', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('로그인은 1분 10회, 11번째는 429 RATE_LIMITED', async () => {
    const ip = '203.0.113.7';
    for (let i = 0; i < 10; i++) {
      const res = await request(app.getHttpServer())
        .post('/v1/auth/google')
        .set('X-Forwarded-For', ip)
        .send({ idToken: 'not-a-real-token' });
      expect(res.status).toBe(401);
    }
    const res = await request(app.getHttpServer())
      .post('/v1/auth/google')
      .set('X-Forwarded-For', ip)
      .send({ idToken: 'not-a-real-token' });
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ error: { code: 'RATE_LIMITED', message: expect.any(String) } });
  });

  it('다른 IP 는 따로 센다', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/auth/google')
      .set('X-Forwarded-For', '203.0.113.8')
      .send({ idToken: 'not-a-real-token' });
    expect(res.status).toBe(401);
  });

  it('Render 안쪽 홉(10.x)이 뒤에 붙어도 실제 IP 로 따로 센다 — 모두가 한 칸을 같이 쓰지 않게(#90)', async () => {
    const hit = (client: string) =>
      request(app.getHttpServer())
        .post('/v1/auth/google')
        .set('X-Forwarded-For', `${client}, 10.29.4.17`)
        .send({ idToken: 'not-a-real-token' });
    for (let i = 0; i < 10; i++) expect((await hit('198.51.100.1')).status).toBe(401);
    expect((await hit('198.51.100.1')).status).toBe(429);
    expect((await hit('198.51.100.2')).status).toBe(401); // 같은 안쪽 홉 뒤의 다른 사람
  });

  it('health 는 제한 밖', async () => {
    for (let i = 0; i < 70; i++) {
      await request(app.getHttpServer()).get('/v1/health').set('X-Forwarded-For', '203.0.113.9').expect(200);
    }
  });
});
