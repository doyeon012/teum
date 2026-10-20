import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { setupApp } from './../src/setup.js';

describe('/v1/internal/* (크론)', () => {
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

  it.each(['notifications/dispatch', 'periods/finalize', 'cleanup'])('%s: 비밀 키 맞으면 200', (path) => {
    return request(app.getHttpServer())
      .post(`/v1/internal/${path}`)
      .set('X-Cron-Secret', 'e2e-cron-secret')
      .expect(200)
      .expect((res) => expect(res.body).toMatchObject({ ok: true }));
  });

  it('비밀 키 없으면 404', () => {
    return request(app.getHttpServer()).post('/v1/internal/notifications/dispatch').expect(404);
  });

  it('틀리면 404', () => {
    return request(app.getHttpServer())
      .post('/v1/internal/cleanup')
      .set('X-Cron-Secret', 'wrong')
      .expect(404);
  });
});
