import { Module } from '@nestjs/common';
import { AdminUsersController } from './admin-users.controller.js';
import { AdminUsersService } from './admin-users.service.js';

// 집계 모듈(코드설계 2장) — 다른 모듈 테이블을 읽기 전용 SQL 로 읽을 수 있다. 소유: admin_actions (login_events·inquiries 는 뒤 이슈).
@Module({
  controllers: [AdminUsersController],
  providers: [AdminUsersService],
})
export class AdminModule {}
