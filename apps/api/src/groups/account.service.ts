import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { MeService } from '../users/me.service.js';
import { GroupsService } from './groups.service.js';

// 탈퇴 진입점(#41). users 탈퇴(이름·이메일 지움·토큰 끊기)와 그룹 정리(나가기·주인 넘김·마지막이면 닫기)를 한 트랜잭션으로.
// users 는 맨 아래라 groups 를 못 불러서 위(groups)에서 둘을 묶는다(도연 A안 11-02). ③ 알림 정리가 붙으면 그 위 모듈로 옮긴다.
@Injectable()
export class AccountService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly me: MeService,
    private readonly groups: GroupsService,
  ) {}

  async withdraw(userId: string): Promise<void> {
    await this.db.transaction(async (em) => {
      if (!(await this.me.withdrawTx(em, userId))) return; // 이미 탈퇴 — 두 번 눌러도 204
      await this.groups.leaveAllTx(em, userId);
    });
  }
}
