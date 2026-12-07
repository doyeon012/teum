import { fileURLToPath } from 'node:url';
import type { DataSourceOptions } from 'typeorm';
import { AdminAction } from '../admin/admin-action.entity.js';
import { Category } from '../categories/category.entity.js';
import { ChallengeMember } from '../challenges/challenge-member.entity.js';
import { Challenge } from '../challenges/challenge.entity.js';
import { MemberPeriod } from '../challenges/member-period.entity.js';
import { CronRun } from '../internal/cron-run.entity.js';
import { Inquiry } from '../admin/inquiry.entity.js';
import { WeekException } from '../weeks/week-exception.entity.js';
import { Group } from '../groups/group.entity.js';
import { GroupMember } from '../groups/group-member.entity.js';
import { Record } from '../records/record.entity.js';
import { Plan } from '../records/plan.entity.js';
import { LoginEvent } from '../auth/login-event.entity.js';
import { TimetableBlock } from '../timetables/timetable-block.entity.js';
import { Timetable } from '../timetables/timetable.entity.js';
import { User } from '../users/user.entity.js';
// 순환(timetable ↔ timetable-block) 때문에 user-week 는 맨 뒤 — 앞에 두면 "Cannot access 'Timetable' before initialization"
import { UserWeek } from '../weeks/user-week.entity.js';
import { TeumNamingStrategy } from './naming-strategy.js';
import { MonthlyGoal } from '../monthly-goals/monthly-goal.entity.js';
import { Cheer } from '../groups/cheer.entity.js';
import { ShiftCode } from '../timetables/shift-code.entity.js';
import { WeekShift } from '../weeks/week-shift.entity.js';
import { SuggestionDismissal } from '../challenges/suggestion-dismissal.entity.js';
import { Battle } from '../battles/battle.entity.js';
import { Notification } from '../notifications/notification.entity.js';
import { NotificationPref } from '../notifications/notification-pref.entity.js';
import { PushSubscription } from '../notifications/push-subscription.entity.js';

// 앱(Nest)과 마이그레이션 CLI가 같은 설정을 쓴다. dist에서 실행되므로 경로는 이 파일 기준 .js.
// URL.pathname 은 한글 경로(사이드프로젝트)를 %EC… 로 남겨 glob이 조용히 0개를 찾는다 → fileURLToPath.
const here = fileURLToPath(new URL('.', import.meta.url));

export function dbOptions(url: string): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    namingStrategy: new TeumNamingStrategy(),
    // 경로 패턴(dist/**/*.entity.js)으로 찾으면 테스트(src)와 빌드(dist)의 클래스가 달라 메타데이터를 못 찾는다 → 직접 나열
    entities: [
      User,
      Timetable,
      TimetableBlock,
      UserWeek,
      AdminAction,
      LoginEvent,
      Category,
      Challenge,
      ChallengeMember,
      MemberPeriod,
      Record,
      CronRun,
      Inquiry,
      WeekException,
      Group,
      GroupMember,
      MonthlyGoal,
      Cheer,
      ShiftCode,
      WeekShift,
      SuggestionDismissal,
      Battle,
      NotificationPref,
      PushSubscription,
      Notification,
      Plan,
    ],
    migrations: [`${here}../migrations/*.js`],
    migrationsTableName: 'typeorm_migrations',
    synchronize: false, // 어디서든 끈다. 변경은 마이그레이션 파일로만 (ERD 이름 규칙)
    uuidExtension: 'pgcrypto', // PK 기본값 gen_random_uuid()
    extra: {
      max: 5, // 서버 1대 · 사용자 30명 이하
      connectionTimeoutMillis: 10_000, // Neon이 깨는 동안 기다림
      idleTimeoutMillis: 60_000, // 남는 연결을 쥐고 있지 않아 Neon이 잠들 수 있게 (#11에서 확인)
    },
  };
}
