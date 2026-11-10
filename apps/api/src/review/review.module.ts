import { Module } from '@nestjs/common';
import { BattlesModule } from '../battles/battles.module.js';
import { ChallengesModule } from '../challenges/challenges.module.js';
import { WeeksModule } from '../weeks/weeks.module.js';
import { FinalizeService } from './finalize.service.js';
import { MonthReviewController, ReviewController } from './review.controller.js';
import { MonthReviewService } from './month-review.service.js';
import { ReviewService } from './review.service.js';
import { StatsController } from './stats.controller.js';
import { StatsService } from './stats.service.js';

// 집계 모듈(코드설계 2장): 주 회고 + 기간 확정 크론 소유. 소유 테이블 없음 — 회고 선택은 challenges·weeks 서비스로 쓴다.
// 확정 칸만 FinalizeService 가 직접 UPDATE(사람 단위 한 트랜잭션, 10-26). 크론 진입점은 internal.
@Module({
  imports: [WeeksModule, ChallengesModule, BattlesModule],
  controllers: [ReviewController, MonthReviewController, StatsController],
  providers: [ReviewService, FinalizeService, MonthReviewService, StatsService],
  exports: [FinalizeService],
})
export class ReviewModule {}
