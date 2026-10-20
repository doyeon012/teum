import { Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator.js';
import { CronSecretGuard } from './cron-secret.guard.js';

type RunSummary = { ok: true; job: string; tookMs: number; note: string };

// #12 껍데기: 크론이 실제 주소·비밀 키로 닿는지만 확인한다. 실제 일은 알림(③)·확정(①)에서 채운다.
// 앱 타입(OpenAPI)에는 안 보이게 뺀다.
@ApiExcludeController()
@Public() // Bearer 대신 X-Cron-Secret
@UseGuards(CronSecretGuard)
@Controller('internal')
export class InternalController {
  @Post('notifications/dispatch')
  @HttpCode(200)
  dispatch(): RunSummary {
    return summary('dispatch');
  }

  @Post('periods/finalize')
  @HttpCode(200)
  finalize(): RunSummary {
    return summary('finalize');
  }

  @Post('cleanup')
  @HttpCode(200)
  cleanup(): RunSummary {
    return summary('cleanup');
  }
}

function summary(job: string): RunSummary {
  return { ok: true, job, tookMs: 0, note: 'not implemented yet' };
}
