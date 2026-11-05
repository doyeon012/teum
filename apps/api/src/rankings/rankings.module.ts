import { Module } from '@nestjs/common';
import { GroupsModule } from '../groups/groups.module.js';
import { RankingsController } from './rankings.controller.js';
import { RankingsService } from './rankings.service.js';

// 집계 모듈(코드설계 2장 — admin·rankings·review 줄). 소유 테이블 없음, 읽기 전용 SQL. 그룹 멤버 확인만 groups 서비스로.
@Module({
  imports: [GroupsModule],
  controllers: [RankingsController],
  providers: [RankingsService],
})
export class RankingsModule {}
