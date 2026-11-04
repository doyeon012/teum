import { Module } from '@nestjs/common';
import { ChallengesModule } from '../challenges/challenges.module.js';
import { GroupsModule } from '../groups/groups.module.js';
import { BattlesController } from './battles.controller.js';
import { BattlesService } from './battles.service.js';

// groups·challenges 위(코드설계 2장). battles 소유. 확정 크론(review)이 #43 에서 점수를 매긴다.
@Module({
  imports: [GroupsModule, ChallengesModule],
  controllers: [BattlesController],
  providers: [BattlesService],
  exports: [BattlesService],
})
export class BattlesModule {}
