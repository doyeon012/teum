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

  it('200 + ok·version + server_now (DB 안 건드림)', async () => {
    const res = await request(app.getHttpServer()).get('/v1/health').expect(200);
    expect(res.body).toMatchObject({ ok: true, version: 'dev' });
    expect(res.body.server_now).toMatch(/^\d{4}-\d{2}-\d{2}T/); // 모든 응답에 자동 (API 1-5)
  });

  it('?db=1 은 진짜 Postgres에 SELECT 1', async () => {
    const res = await request(app.getHttpServer()).get('/v1/health?db=1').expect(200);
    expect(res.body).toMatchObject({ ok: true, version: 'dev', db: 'ok' });
  });

  it('버전 없는 경로는 404 — 에러 형식도 통일', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: expect.any(String) } });
  });

  it('DTO 검증 실패는 VALIDATION + details', async () => {
    const res = await request(app.getHttpServer()).post('/v1/auth/google').send({ idToken: 1 }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION');
    expect(Array.isArray(res.body.error.details)).toBe(true);
  });
});
