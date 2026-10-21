import type { Request } from 'express';

export type ClientInfo = { client: string | null; ip: string | null };

// 앱이 보내는 X-Client: ios|android|web/<버전> 과 실제 IP(setup.ts 의 trust proxy). login_events · inquiries 가 쓴다.
export function clientInfo(req: Request): ClientInfo {
  const raw = req.header('x-client')?.trim() ?? '';
  const client = /^(ios|android|web)(\/[\w.-]{1,32})?$/.test(raw) ? raw : null;
  return { client, ip: req.ip ?? null };
}
