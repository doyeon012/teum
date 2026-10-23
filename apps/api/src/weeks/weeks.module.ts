import { Module } from '@nestjs/common';
import { TimetablesModule } from '../timetables/timetables.module.js';
import { WeeksController } from './weeks.controller.js';
import { WeeksService } from './weeks.service.js';

// timetables 위(코드설계 2장). user_weeks 는 여기 소유 — 주 행 get-or-create · 틈 저장.
@Module({
  imports: [TimetablesModule],
  controllers: [WeeksController],
  providers: [WeeksService],
  exports: [WeeksService],
})
export class WeeksModule {}
