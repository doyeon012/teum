import { Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { LoginEventsService } from '../auth/login-events.service.js';
import { Public } from '../auth/public.decorator.js';
import { CronSecretGuard } from './cron-secret.guard.js';

type RunSummary = { ok: true; job: string; tookMs: number; note: string };

// 크론 진입점. 각 모듈 서비스를 순서대로 부르기만 한다. 알림(③)·확정(①)은 아직 껍데기. 앱 타입(OpenAPI)에는 안 보이게 뺀다.
@ApiExcludeController()
@Public() // Bearer 대신 X-Cron-Secret
@UseGuards(CronSecretGuard)
@Controller('internal')
export class InternalController {
  constructor(private readonly loginEvents: LoginEventsService) {}

  @Post('notifications/dispatch')
  @HttpCode(200)
  dispatch(): RunSummary {
    return summary('dispatch', 0, 'not implemented yet');
  }

  @Post('periods/finalize')
  @HttpCode(200)
  finalize(): RunSummary {
    return summary('finalize', 0, 'not implemented yet');
  }

  // 보존 기한 지난 행 삭제(인프라 7장). 지금은 login_events 90일만 — 알림·기록은 그 테이블이 생길 때.
  @Post('cleanup')
  @HttpCode(200)
  async cleanup(): Promise<RunSummary> {
    const started = Date.now();
    const n = await this.loginEvents.cleanup();
    return summary('cleanup', Date.now() - started, `login_events ${n}줄 삭제`);
  }
}

function summary(job: string, tookMs: number, note: string): RunSummary {
  return { ok: true, job, tookMs, note };
}
