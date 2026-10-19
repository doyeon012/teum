import { writeFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { buildOpenApi, setupApp } from '../setup.js';

// 서버를 띄우지 않고 openapi.json 만 만든다 → apps/mobile 이 타입을 생성한다(npm run gen:api).
const app = await NestFactory.create(AppModule, { logger: false });
setupApp(app);
await app.init();
writeFileSync('openapi.json', JSON.stringify(buildOpenApi(app), null, 2) + '\n');
await app.close();
