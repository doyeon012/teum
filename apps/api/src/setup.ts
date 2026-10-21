import { type INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import helmet from 'helmet';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { ServerNowInterceptor } from './common/server-now.interceptor.js';

// main.ts·테스트·OpenAPI 생성이 같은 설정을 쓰도록 한곳에 둔다.
export function setupApp(app: INestApplication): void {
  // Render 프록시 뒤라 X-Forwarded-For 를 믿어야 req.ip 가 실제 IP (요청 제한·login_events.ip)
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.use(helmet()); // JSON API 라 기본값. CSP 는 웹 빌드(Vercel) 쪽 일
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' }); // → /v1/...
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new ServerNowInterceptor());
  const origins = (process.env.WEB_ORIGIN ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  // 앱은 출처가 없어 대상 아님. 웹 빌드 주소만 허용. 자동 연장 토큰 헤더는 웹 JS 가 읽을 수 있게 노출
  app.enableCors({ origin: origins, exposedHeaders: ['X-New-Token'] });
}

export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder().setTitle('틈 API').setVersion('1').addBearerAuth().build();
  return SwaggerModule.createDocument(app, config);
}
