import { Module } from '@nestjs/common';
import { WeeksController } from './weeks.controller.js';

// timetables 위(코드설계 2장). 지금은 미리보기(계산만)라 DB 를 안 쓴다 — 주 행(user_weeks)은 '이번 주 틈 화면'에서.
@Module({
  controllers: [WeeksController],
})
export class WeeksModule {}
