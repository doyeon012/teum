import { HttpException } from '@nestjs/common';

// API 1-3 에러 형식: { error: { code, message } }. 화면은 code 로 분기한다.
export function apiError(status: number, code: string, message: string): HttpException {
  return new HttpException({ error: { code, message } }, status);
}
