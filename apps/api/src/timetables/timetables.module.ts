import { Module } from '@nestjs/common';
import { TimetablesController } from './timetables.controller.js';
import { TimetablesService } from './timetables.service.js';

// users·auth 바로 위(코드설계 2장). weeks 가 hasAny·기본 시간표 조회를 가져다 쓴다.
@Module({
  controllers: [TimetablesController],
  providers: [TimetablesService],
  exports: [TimetablesService],
})
export class TimetablesModule {}
