import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { map, type Observable } from 'rxjs';

// 모든 JSON 객체 응답에 server_now 를 붙인다(API 1-5: 타이머 경과·"방금 끝"은 서버 시각 기준). 손으로 넣다 빠뜨리지 않게 한곳에서.
@Injectable()
export class ServerNowInterceptor implements NestInterceptor {
  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((body) => (isPlainObject(body) && !('server_now' in body) ? { ...body, server_now: new Date().toISOString() } : body)),
    );
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
}
