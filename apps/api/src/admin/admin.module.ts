import { Module } from '@nestjs/common';
import { AdminUsersController } from './admin-users.controller.js';
import { AdminUsersService } from './admin-users.service.js';
import { AdminCronsController } from './crons.controller.js';
import { AdminCronsService } from './crons.service.js';
import { AdminInquiriesController, InquiriesController } from './inquiries.controller.js';
import { InquiriesService } from './inquiries.service.js';
import { AdminLoginEventsController } from './login-events.controller.js';
import { AdminLoginEventsService } from './login-events.service.js';

// 집계 모듈(코드설계 2장) — 다른 모듈 테이블을 읽기 전용 SQL 로 읽을 수 있다. 소유: admin_actions, inquiries(사용자 API 포함). login_events 는 auth 가 쓰고 여기서 읽는다.
@Module({
  controllers: [AdminUsersController, AdminLoginEventsController, InquiriesController, AdminInquiriesController, AdminCronsController],
  providers: [AdminUsersService, AdminLoginEventsService, InquiriesService, AdminCronsService],
})
export class AdminModule {}
