import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { setupApp } from './../src/setup.js';

describe('GET /v1/health', () => {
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

  it('200 + ok·version (DB 안 건드림)', () => {
    return request(app.getHttpServer()).get('/v1/health').expect(200).expect({ ok: true, version: 'dev' });
  });

  it('?db=1 은 진짜 Postgres에 SELECT 1', () => {
    return request(app.getHttpServer())
      .get('/v1/health?db=1')
      .expect(200)
      .expect({ ok: true, version: 'dev', db: 'ok' });
  });

  it('버전 없는 경로는 404', () => {
    return request(app.getHttpServer()).get('/health').expect(404);
  });
});
