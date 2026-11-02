import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MeController } from './me.controller.js';
import { MeService } from './me.service.js';
import { User } from './user.entity.js';

// 맨 아래 모듈. 아무도 부르지 않는다(코드설계 2장). me 는 users 가 소유.
@Module({
  imports: [TypeOrmModule.forFeature([User])],
  controllers: [MeController],
  providers: [MeService],
  exports: [TypeOrmModule, MeService], // MeService.withdrawTx — 탈퇴 진입점(groups AccountService, #41)
})
export class UsersModule {}
