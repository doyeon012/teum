import { MonthlyGoalsModule } from '../monthly-goals/monthly-goals.module.js';
import { Module } from '@nestjs/common';
import { CategoriesModule } from '../categories/categories.module.js';
import { WeeksModule } from '../weeks/weeks.module.js';
import { ChallengesController, ContinueController, DismissalsController } from './challenges.controller.js';
import { ChallengesService } from './challenges.service.js';

// weeks 위(코드설계 2장). challenges·challenge_members·member_periods 소유. OVER_GAP 판단에 weeks 의 틈, 카테고리 검사에 categories 를 쓴다.
@Module({
  imports: [WeeksModule, CategoriesModule, MonthlyGoalsModule],
  controllers: [ChallengesController, ContinueController, DismissalsController],
  providers: [ChallengesService],
  exports: [ChallengesService],
})
export class ChallengesModule {}
