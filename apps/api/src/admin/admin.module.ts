import { AdminNotificationsController } from './notifications-admin.controller.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { MonthlyGoalsModule } from '../monthly-goals/monthly-goals.module.js';
import { Module } from '@nestjs/common';
import { CategoriesModule } from '../categories/categories.module.js';
import { ChallengesModule } from '../challenges/challenges.module.js';
import { GroupsModule } from '../groups/groups.module.js';
import { RecordsModule } from '../records/records.module.js';
import { TimetablesModule } from '../timetables/timetables.module.js';
import { UsersModule } from '../users/users.module.js';
import { WeeksModule } from '../weeks/weeks.module.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';
import { AdminUsersController } from './admin-users.controller.js';
import { AdminUsersService } from './admin-users.service.js';
import { AdminCronsController } from './crons.controller.js';
import { AdminCronsService } from './crons.service.js';
import { AdminInquiriesController, InquiriesController } from './inquiries.controller.js';
import { InquiriesService } from './inquiries.service.js';
import { AdminLoginEventsController } from './login-events.controller.js';
import { AdminLoginEventsService } from './login-events.service.js';

// 집계 모듈(코드설계 2장) — 다른 모듈 테이블을 읽기 전용 SQL 로 읽을 수 있다. 소유: admin_actions, inquiries(사용자 API 포함). login_events 는 auth 가 쓰고 여기서 읽는다.
// 탈퇴 진입점(AccountController, DELETE /me)도 여기 — 맨 위라 개인 내용을 가진 모듈을 다 부를 수 있어서(#90, 11-03).
@Module({
  imports: [
    UsersModule,
    GroupsModule,
    RecordsModule,
    ChallengesModule,
    MonthlyGoalsModule,
    NotificationsModule,
    CategoriesModule,
    TimetablesModule,
    WeeksModule,
  ],
  controllers: [
    AdminNotificationsController,
    AdminUsersController,
    AdminLoginEventsController,
    InquiriesController,
    AdminInquiriesController,
    AdminCronsController,
    AccountController,
  ],
  providers: [AdminUsersService, AdminLoginEventsService, InquiriesService, AdminCronsService, AccountService],
})
export class AdminModule {}
