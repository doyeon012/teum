import { Module } from '@nestjs/common';
import { CategoriesModule } from '../categories/categories.module.js';
import { MonthlyGoalsController } from './monthly-goals.controller.js';
import { MonthlyGoalsService } from './monthly-goals.service.js';

// challenges 아래(#37, 11-03): challenges 가 연결할 목표가 내 것·그 달인지 monthOfMine 으로 묻는다. 월 회고 숫자는 review 가 읽기 전용 SQL 로.
@Module({ imports: [CategoriesModule], controllers: [MonthlyGoalsController], providers: [MonthlyGoalsService], exports: [MonthlyGoalsService] })
export class MonthlyGoalsModule {}
