import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CategoriesService } from '../categories/categories.service.js';
import { ChallengesService } from '../challenges/challenges.service.js';
import { GroupsService } from '../groups/groups.service.js';
import { RecordsService } from '../records/records.service.js';
import { TimetablesService } from '../timetables/timetables.service.js';
import { MeService } from '../users/me.service.js';
import { WeeksService } from '../weeks/weeks.service.js';
import { MonthlyGoalsService } from '../monthly-goals/monthly-goals.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { InquiriesService } from './inquiries.service.js';

// 탈퇴 진입점(DELETE /me, #41·#90). 정책(기획노트 '탈퇴'): 확정된 집계 숫자(user_weeks·member_periods)만 남기고 개인 내용은 지운다.
// 지우는 테이블 주인이 여러 모듈(records·admin 은 groups 보다 위)이라 맨 위 admin 에서 한 트랜잭션으로 묶는다(11-03, A안).
@Injectable()
export class AccountService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly me: MeService,
    private readonly groups: GroupsService,
    private readonly records: RecordsService,
    private readonly challenges: ChallengesService,
    private readonly categories: CategoriesService,
    private readonly timetables: TimetablesService,
    private readonly weeks: WeeksService,
    private readonly inquiries: InquiriesService,
    private readonly monthlyGoals: MonthlyGoalsService,
    private readonly notifications: NotificationsService,
  ) {}

  // 모든 기기에서 로그아웃(#124) — 토큰 무효 + 푸시 구독 삭제를 한 트랜잭션에서(users 는 notifications 보다 아래라 여기서 묶음)
  async logoutAll(userId: string): Promise<void> {
    await this.db.transaction(async (em) => {
      await this.me.logoutAllTx(em, userId);
      await this.notifications.dropDevices(em, userId);
    });
  }

  async withdraw(userId: string): Promise<void> {
    await this.db.transaction(async (em) => {
      if (!(await this.me.withdrawTx(em, userId))) return; // 이미 탈퇴 — 두 번 눌러도 204
      await this.groups.leaveAllTx(em, userId); // 그룹·그룹 챌린지 참여 끊기, 주인 넘김
      await this.records.purgeForWithdraw(em, userId);
      await this.challenges.anonymizeForWithdraw(em, userId);
      await this.monthlyGoals.purgeForWithdraw(em, userId);
      await this.notifications.purgeForWithdraw(em, userId); // 푸시 구독·알림 설정·대기 알림(#29) // 월 목표 문장(#37) — 기간 목표의 연결은 FK 가 null 로
      await this.categories.purgeForWithdraw(em, userId);
      await this.weeks.purgeForWithdraw(em, userId); // 근무표(week_shifts)가 근무 코드를 가리켜(RESTRICT) timetables 보다 먼저
      await this.timetables.purgeForWithdraw(em, userId);
      await this.inquiries.anonymizeForWithdraw(em, userId);
      // 남는 것: users 행(이름 없음), user_weeks·member_periods 확정 숫자, 그룹 챌린지 이름, 문의 행(본문 가림), login_events(90일 정리 크론)
    });
  }
}
