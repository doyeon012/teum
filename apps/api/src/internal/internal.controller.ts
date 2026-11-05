import { Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { LoginEventsService } from '../auth/login-events.service.js';
import { Public } from '../auth/public.decorator.js';
import { apiError } from '../common/errors.js';
import { FinalizeService } from '../review/finalize.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RecordsService } from '../records/records.service.js';
import { CronRunsService } from './cron-runs.service.js';
import { CronSecretGuard } from './cron-secret.guard.js';

type RunSummary = { ok: true; job: string; tookMs: number; note: string };

// 크론 진입점. 각 모듈 서비스를 순서대로 부르기만 한다. 알림 발송은 #29. 끝나면 cron_runs 에 성공/실패. 앱 타입(OpenAPI)에는 안 보이게 뺀다.
@ApiExcludeController()
@Public() // Bearer 대신 X-Cron-Secret
@UseGuards(CronSecretGuard)
@Controller('internal')
export class InternalController {
  constructor(
    private readonly loginEvents: LoginEventsService,
    private readonly finalizer: FinalizeService,
    private readonly notifications: NotificationsService,
    private readonly records: RecordsService,
    private readonly runs: CronRunsService,
  ) {}

  // 알림 발송(API 3-4, #29). cron-job.org 매시 5분. 채우기 → 복구 → 만료 → 집기·보내기. 겹쳐 불려도 두 번 안 감(SKIP LOCKED·유니크).
  // 응답은 작은 요약 한 줄(#69 — cron-job.org 가 큰 응답이면 크론을 끔).
  @Post('notifications/dispatch')
  @HttpCode(200)
  async dispatch(): Promise<RunSummary> {
    const started = Date.now();
    let ok = false;
    try {
      const r = await this.notifications.dispatch();
      ok = true;
      return summary(
        'dispatch',
        Date.now() - started,
        `채움 ${r.filled} · 보냄 ${r.sent} · 실패 ${r.failed} · 취소 ${r.canceled} · 만료 ${r.expired} · 복구 ${r.recovered}`,
      );
    } finally {
      await this.runs.record('dispatch', ok);
    }
  }

  // 기간 확정(API 3-3). cron-job.org 월 12:00·14:00 + 매달 1일 12:00 KST. 할 게 없으면 바로 끝(멱등). 한 사람이라도 실패하면 cron_runs false + 500.
  @Post('periods/finalize')
  @HttpCode(200)
  async finalize(): Promise<RunSummary> {
    const started = Date.now();
    let ok = false;
    try {
      const r = await this.finalizer.run();
      ok = r.failed === 0;
      if (!ok) throw apiError('INTERNAL', `확정 ${r.failed}건 실패 — 다음 실행이 다시 집어요`);
      return summary(
        'finalize',
        Date.now() - started,
        `새 주 행 ${r.createdWeeks} · 주 ${r.weeks} · 기간 ${r.periods} · 대결 ${r.battles}`,
      );
    } finally {
      await this.runs.record('finalize_week', ok);
    }
  }

  // 보존 기한 지난 행 삭제(인프라 7장) — login_events 90일 · 보낸 알림 30일(#29) · 지운 기록 30일(#124).
  @Post('cleanup')
  @HttpCode(200)
  async cleanup(): Promise<RunSummary> {
    const started = Date.now();
    let ok = false;
    try {
      const n = await this.loginEvents.cleanup();
      const m = await this.notifications.cleanup(); // 보낸·취소·실패 알림 30일(#29)
      const k = await this.records.cleanupDeleted(); // 지운 기록 30일(#124)
      ok = true;
      return summary('cleanup', Date.now() - started, `login_events ${n}줄 · 알림 ${m}줄 · 지운 기록 ${k}줄 삭제`);
    } finally {
      await this.runs.record('cleanup', ok);
    }
  }
}

function summary(job: string, tookMs: number, note: string): RunSummary {
  return { ok: true, job, tookMs, note };
}
