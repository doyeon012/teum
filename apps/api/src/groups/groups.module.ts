import { Module } from '@nestjs/common';
import { ChallengesModule } from '../challenges/challenges.module.js';
import { UsersModule } from '../users/users.module.js';
import { AccountService } from './account.service.js';
import { AccountController, GroupsController, InvitesController } from './groups.controller.js';
import { GroupsService } from './groups.service.js';

// challenges 위(groups → challenges, 코드설계 2-1). groups·group_members 소유. 그룹 챌린지 조회·참여는 ChallengesService 로.
@Module({
  imports: [ChallengesModule, UsersModule],
  controllers: [GroupsController, InvitesController, AccountController],
  providers: [GroupsService, AccountService],
  exports: [GroupsService],
})
export class GroupsModule {}
