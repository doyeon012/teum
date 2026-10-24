import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { ClientInfo } from '../common/client.js';
import { LoginEvent, type LoginFailReason } from './login-event.entity.js';

const KEEP_DAYS = 90;
const BATCH = 1000;

@Injectable()
export class LoginEventsService {
  private readonly log = new Logger(LoginEventsService.name);

  constructor(@InjectDataSource() private readonly db: DataSource) {}

  // 로그인과 같은 트랜잭션이 아니다 — 기록이 실패해도 로그인은 되게(로그만 남김).
  async record(input: { userId: string | null; reason: LoginFailReason | null; client: ClientInfo }): Promise<void> {
    try {
      await this.db.getRepository(LoginEvent).insert({
        userId: input.userId,
        result: input.reason ? 'fail' : 'success',
        reason: input.reason,
        client: input.client.client,
        ip: input.client.ip,
      });
    } catch (e) {
      this.log.warn(`login_events insert failed: ${(e as Error).message}`);
    }
  }

  // 보존 기한(90일) 지난 행 삭제. LIMIT 로 나눠서(인프라 7장) — 한 번에 BATCH 씩, 최대 rounds 번.
  async cleanup(now = new Date(), rounds = 20): Promise<number> {
    const before = new Date(now.getTime() - KEEP_DAYS * 86_400_000);
    let total = 0;
    for (let i = 0; i < rounds; i++) {
      const [, n] = (await this.db.query(
        `DELETE FROM login_events WHERE id IN (SELECT id FROM login_events WHERE created_at < $1 ORDER BY created_at LIMIT $2)`,
        [before, BATCH],
      )) as [unknown, number];
      total += n;
      if (n < BATCH) break;
    }
    return total;
  }
}
