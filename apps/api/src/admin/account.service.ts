import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { apiError } from '../common/errors.js';
import { AdminAction } from './admin-action.entity.js';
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
    await this.db.transaction((em) => this.withdrawTx(em, userId));
  }

  // 막힌 사람의 탈퇴를 관리자가 대신(#124 보안 — 막히면 로그인이 안 돼 스스로 못 함 → 문의로 받아 처리). 막힌 사람만, 내 계정은 안 됨.
  // 탈퇴와 같은 트랜잭션에 admin_actions 'withdraw_user'(이유)를 남긴다. 이미 탈퇴면 기록 없이 그대로.
  async withdrawByAdmin(adminId: string, targetId: string, reason: string | null): Promise<void> {
    if (adminId === targetId) throw apiError('ADMIN_SELF');
    await this.db.transaction(async (em) => {
      const [u] = (await em.query('SELECT disabled_at, deleted_at FROM users WHERE id = $1 FOR UPDATE', [
        targetId,
      ])) as {
        disabled_at: Date | null;
        deleted_at: Date | null;
      }[];
      if (!u) throw apiError('NOT_FOUND');
      if (u.deleted_at) return;
      if (!u.disabled_at)
        throw apiError('VALIDATION', '막힌 사람만 대신 탈퇴할 수 있어요 — 다른 사람은 본인이 설정에서');
      await this.withdrawTx(em, targetId);
      await em.getRepository(AdminAction).insert({
        adminId,
        action: 'withdraw_user',
        targetType: 'user',
        targetId,
        detail: { reason } as object,
      });
    });
  }

  private async withdrawTx(em: EntityManager, userId: string): Promise<void> {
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
  }
}
