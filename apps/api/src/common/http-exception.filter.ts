import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { type ApiErrorBody, apiError, ERRORS } from './errors.js';

// 모든 에러를 { error: { code, message } } 한 형식으로 (코드설계 2-4).
// apiError 로 던진 것은 그대로, Nest 기본 400(검증)·404·그 외 HttpException 은 코드로 바꾸고, 모르는 에러는 INTERNAL(문구 숨김, 로그만).
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly log = new Logger('Http');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const { status, body } = toBody(exception);
    if (status >= 500) this.log.error(exception instanceof Error ? exception.stack : String(exception));
    res.status(status).json(body);
  }
}

function toBody(e: unknown): { status: number; body: ApiErrorBody } {
  if (e instanceof HttpException) {
    const status = e.getStatus();
    const raw = e.getResponse();
    if (isApiErrorBody(raw)) return { status, body: raw };
    // ValidationPipe: { message: string[] } → VALIDATION + details
    if (status === 400) {
      const msgs = typeof raw === 'object' && raw && 'message' in raw ? (raw as { message: unknown }).message : undefined;
      return { status, body: bodyOf('VALIDATION', undefined, Array.isArray(msgs) ? msgs : undefined) };
    }
    if (status === 404) return { status, body: bodyOf('NOT_FOUND') };
    if (status === 401) return { status, body: bodyOf('UNAUTHENTICATED') };
    if (status === 403) return { status, body: bodyOf('FORBIDDEN') };
    if (status === 429) return { status, body: bodyOf('RATE_LIMITED') };
    if (status < 500) return { status, body: bodyOf('VALIDATION', typeof raw === 'string' ? raw : undefined) };
  }
  return { status: ERRORS.INTERNAL.status, body: bodyOf('INTERNAL') };
}

function bodyOf(code: keyof typeof ERRORS, message?: string, details?: unknown): ApiErrorBody {
  return apiError(code, message, details).getResponse() as ApiErrorBody;
}

function isApiErrorBody(v: unknown): v is ApiErrorBody {
  return typeof v === 'object' && v !== null && 'error' in v && typeof (v as ApiErrorBody).error?.code === 'string';
}
