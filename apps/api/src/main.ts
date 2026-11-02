import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import type { Env } from './config/env.js';
import { buildOpenApi, setupApp } from './setup.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger)); // Nest Logger 호출이 전부 pino 한 줄 JSON 으로
  setupApp(app);
  // 운영에선 /docs 를 열지 않는다 — 관리자 API 는 '없는 척 404' 인데 문서엔 경로가 다 보여서(보안 점검 #90, 11-02). openapi.json 은 빌드 때 만든다
  if (process.env.NODE_ENV !== 'production') SwaggerModule.setup('docs', app, buildOpenApi(app));
  await app.listen(app.get(ConfigService<Env, true>).get('PORT', { infer: true }));
}
await bootstrap();
