import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { decodeCursor, encodeCursor } from '../common/cursor.js';
import type { LoginEventDto, LoginEventsPageDto, LoginEventsQuery } from './login-events.dto.js';

type Row = {
  id: string;
  created_at: Date;
  created_at_raw: string; // 커서용(µs 보존)
  user_id: string | null;
  nickname: string | null;
  deleted_at: Date | null;
  result: 'success' | 'fail';
  reason: string | null;
  client: string | null;
  ip: string | null;
};

// 집계 모듈 읽기 전용 SQL(코드설계 2장 예외 1). 시각·내용 노출 없음 — 로그인 사실만.
@Injectable()
export class AdminLoginEventsService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async list(q: LoginEventsQuery): Promise<LoginEventsPageDto> {
    const limit = q.limit ?? 50;
    const cursor = decodeCursor(q.cursor);
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, v: unknown) => {
      params.push(v);
      return sql.replace('?', `$${params.length}`);
    };
    if (q.userId) where.push(add('e.user_id = ?', q.userId));
    if (q.result) where.push(add('e.result = ?', q.result));
    if (cursor) where.push(`(e.created_at, e.id) < (${add('?', cursor.createdAt)}::timestamptz, ${add('?', cursor.id)}::uuid)`);
    const rows = (await this.db.query(
      `SELECT e.id, e.created_at, e.created_at::text AS created_at_raw, e.user_id, u.nickname, u.deleted_at, e.result, e.reason, e.client, host(e.ip) AS ip
         FROM login_events e LEFT JOIN users u ON u.id = e.user_id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT ${limit + 1}`,
      params,
    )) as Row[];
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toDto),
      nextCursor: rows.length > limit && last ? encodeCursor({ createdAt: last.created_at_raw, id: last.id }) : null,
    };
  }
}

function toDto(r: Row): LoginEventDto {
  return {
    id: r.id,
    createdAt: r.created_at,
    userId: r.user_id,
    nickname: r.deleted_at ? '나간 사람' : r.nickname, // 탈퇴자 닉네임의 id 조각은 안 보냄(접두어 말고 deleted_at 으로, 리뷰 10-26)
    result: r.result,
    reason: r.reason,
    client: r.client,
    ip: maskIp(r.ip),
  };
}

// IPv4 는 앞 두 칸만, IPv6 는 앞 두 묶음만 (화면별데이터 29번 "뒷자리 가림")
export function maskIp(ip: string | null): string | null {
  if (!ip) return null;
  ip = ip.replace(/^::ffff:/, ''); // IPv4-mapped IPv6(직접 연결) 는 IPv4 로
  if (ip.includes(':')) return `${ip.split(':').slice(0, 2).join(':')}:…`;
  return `${ip.split('.').slice(0, 2).join('.')}.x.x`;
}
