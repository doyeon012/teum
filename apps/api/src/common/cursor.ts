import { apiError } from './errors.js';

// 쌓이는 목록(관리자·내 문의)의 커서(API 1장): (created_at DESC, id DESC) 정렬, 커서는 마지막 줄의 둘을 불투명 문자열로.
// created_at 은 DB 텍스트(µs) 그대로 — JS Date 로 바꾸면 ms 로 깎여 같은 ms 의 줄이 빠진다(리뷰 10-25).
export type Cursor = { createdAt: string; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function encodeCursor(c: Cursor): string {
  return Buffer.from(`${c.createdAt}|${c.id}`).toString('base64url');
}

export function decodeCursor(raw: string | undefined): Cursor | null {
  if (!raw) return null;
  const [createdAt, id] = Buffer.from(raw, 'base64url').toString().split('|');
  if (!createdAt || Number.isNaN(Date.parse(createdAt)) || !UUID.test(id ?? '')) throw apiError('VALIDATION', '커서가 이상해요');
  return { createdAt, id: id! };
}
