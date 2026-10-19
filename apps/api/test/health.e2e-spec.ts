import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { setupApp } from './../src/setup.js';

describe('GET /v1/health', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('200 + ok·version', () => {
    return request(app.getHttpServer())
      .get('/v1/health')
      .expect(200)
      .expect({ ok: true, version: 'dev' });
  });

  it('버전 없는 경로는 404', () => {
    return request(app.getHttpServer()).get('/health').expect(404);
  });
});
