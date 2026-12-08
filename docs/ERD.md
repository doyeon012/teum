# 틈 ERD

> Postgres 15+. 스토리보드 30화면 + 정책 기준. 지금 규칙만 적는다 — v1 이후 바뀐 과정과 논쟁 기록은 git 기록(`git log -p docs/ERD.md`).
> 원칙: **그 주(그 달)의 숫자는 그때 확정해서 남긴다** — 나중에 시간표·목표·기록을 고쳐도 지난 회고와 팀 점수가 바뀌지 않게.

## 테이블 26개 — 만드는 순서대로

| 단계 | 테이블 | 개수 |
|---|---|---|
| ① 혼자 쓰기 | users, timetables, timetable_blocks, categories, challenges, challenge_members, member_periods, records, user_weeks | 9 |
| ① 어드민 | login_events, admin_actions, inquiries, cron_runs (+ `users.role`·`disabled_at`·`last_seen_at`) | 4 |
| ③ 알림 | push_subscriptions, notification_prefs, notifications | 3 |
| ④ 틈 변화·월간 | shift_codes, week_shifts, monthly_goals, suggestion_dismissals (week_exceptions 는 11-02 6-1 #30 에서 먼저) | 4 |
| ⑤ 그룹 | groups, group_members, cheers | 3 |
| ⑥ 팀 대결 | battles | 1 |
| 틈 계획 (12-04 #207) | plans | 1 |

뒤 단계 테이블은 그 단계에서 빈 테이블로 추가한다. ①의 13개는 나중에 넣으면 과거 데이터(목표·확정 숫자·로그인 기록)를 되살릴 수 없어서 ① 안에서 전부 넣는다(11-02 기준 13개 전부 들어감).

> 어드민은 ① 기본부터(2026-10-16 도연 결정). 시스템 로그(에러·요청)는 DB가 아니라 로그 서비스(Render 기본 로그)로, DB에는 업무 기록(로그인·관리자 행동·문의)만.

```mermaid
erDiagram
  users ||--o{ timetables : ""
  timetables ||--o{ timetable_blocks : ""
  users ||--o{ categories : "가입 때 기본 11개 복사"
  categories ||--o{ categories : "대분류 › 소분류"
  users ||--o{ challenges : "만든 사람"
  categories o|--o{ challenges : ""
  groups o|--o{ challenges : "그룹 챌린지"
  challenges ||--o{ challenge_members : ""
  users ||--o{ challenge_members : ""
  challenge_members ||--o{ member_periods : "주(달)마다 목표"
  monthly_goals o|--o{ member_periods : "월 목표 연결"
  categories o|--o{ monthly_goals : ""
  challenge_members ||--o{ records : ""
  users ||--o{ records : "타이머 하나 제약용"
  users ||--o{ user_weeks : "주마다 1행"
  timetables o|--o{ user_weeks : "그 주에 쓴 시간표"
  users ||--o{ shift_codes : ""
  users ||--o{ week_shifts : ""
  users ||--o{ week_exceptions : ""
  users ||--o{ plans : ""
  challenges ||--o{ plans : "틈에 넣은 할 일"
  users ||--o{ monthly_goals : ""
  users ||--o{ suggestion_dismissals : ""
  users ||--o{ push_subscriptions : ""
  users ||--o{ notification_prefs : ""
  users ||--o{ notifications : ""
  records o|--o{ notifications : "타이머 알림(record_id)"
  users ||--o{ login_events : ""
  users ||--o{ admin_actions : "관리자"
  users ||--o{ inquiries : "문의한 사람"
  groups ||--o{ group_members : ""
  users ||--o{ group_members : ""
  groups ||--o{ battles : "a팀 / b팀"
  challenges o|--o{ battles : "challenge_a / challenge_b"
  users ||--o{ cheers : "보낸"
  users ||--o{ cheers : "받은"
  challenge_members o|--o{ cheers : "어느 챌린지에 (순위에서 보내면 없음)"

  users {
    uuid id PK
    text google_sub UK
    text email "탈퇴 시 삭제"
    text name "탈퇴 시 삭제"
    text nickname UK "순위에 보이는 이름 — 가입 때 자동 '틈러1234', 수정 가능"
    int token_version "모든 기기 로그아웃 때 +1, JWT와 비교"
    bool hide_from_ranking "순위에 안 나오기"
    text_arr types "null=아직 안 고름, []=건너뜀. worker·student·highschool·homemaker·freelancer·owner·shift (parent·custom 은 예전 값, 11-13)"
    text custom_type "'+ 직접' 유형 이름, custom일 때만"
    bool meals_as_gap
    text role "user·admin"
    int best_streak "최고 연속(주) — 줄어들지 않음"
    timestamptz last_seen_at "마지막 접속, 하루 1번만 갱신"
    timestamptz created_at
    timestamptz disabled_at "관리자가 로그인 막음 — 탈퇴와 별개"
    timestamptz deleted_at
  }
  timetables {
    uuid id PK
    uuid user_id FK
    text name "평일 출근, 방학"
    bool is_default
    timestamptz created_at
    timestamptz archived_at "고치면 새 행, 옛 행은 보관"
  }
  timetable_blocks {
    uuid id PK
    uuid timetable_id FK
    smallint weekday "0=월…6=일"
    smallint start_min "0~1439 (KST 분)"
    smallint end_min "start_min+1~2880, 자정 넘으면 다음 날 분 그대로(1행)"
    text kind "sleep·meal·fixed·commute·rest (commute 는 틈으로 셈 — 앱에서 '이동 중 틈으로 쓰기'를 켠 출근 · 퇴근 칸만(12-08 #209), rest 는 쉬기 = 틈에서 뺌, 10-23)"
    text label
  }
  categories {
    uuid id PK
    uuid user_id FK "NOT NULL"
    uuid parent_id FK "null=대분류, 같은 사람 것만"
    text name
    bool hidden "지우지 않고 숨김"
    smallint sort "기본 11개 순서, 소분류는 created_at 순"
    timestamptz created_at
  }
  challenges {
    uuid id PK
    uuid owner_id FK
    text name
    uuid category_id FK
    text measure "time·count·count_min"
    text period "week·month"
    bool repeats "다음에도 이어하기"
    text scope "solo·group (바꾸기 없음)"
    uuid group_id FK "scope=group일 때만. FK 는 #38(11-02)에서 붙임"
    bool is_habit "틈 0분"
    text when_hint "틈 묶음 코드: commute·lunch·evening·weekend·null"
    timestamptz created_at
    timestamptz archived_at
  }
  challenge_members {
    uuid id PK
    uuid challenge_id FK
    uuid user_id FK
    timestamptz joined_at
    timestamptz left_at
  }
  member_periods {
    uuid id PK
    uuid member_id FK
    date period_start "주=KST 월요일, 달=1일"
    date period_end
    int target "분 또는 회"
    smallint min_session_minutes "횟수+최소일 때 1회 최소, 그 기간 스냅샷"
    int original_target "조정 전 — 처음 조정 때만 (#33)"
    timestamptz adjusted_at
    int gap_at_adjust "조정할 때 틈(분) — 이보다 더 줄어야 다시 묻는다"
    uuid monthly_goal_id FK "월 목표 연결(개인, #37) — 지우면 null, 같은 달이면 다음 기간이 이어받음"
    text outcome "carry·stop·null"
    numeric achieved_rate "numeric(5,4) 확정 달성률(0~1)"
    timestamptz finalized_at
  }
  records {
    uuid id PK "서버가 만듦"
    uuid user_id FK
    uuid member_id FK
    uuid client_event_id "기기가 만듦(중복 방지)"
    timestamptz started_at
    timestamptz ended_at "null = 켜진 타이머"
    smallint qty "기본 1 (코테 2문제=2)"
    text source "tap·plus·timer·edit"
    int rev "서버만 올림. 기기는 고칠 때 baseRev 를 보냄(다르면 충돌)"
    timestamptz created_at
    timestamptz changed_at "타이머 끄기·고치기 서버 시각 — 확정은 coalesce(changed_at, created_at) <= 마감(#124)"
    timestamptz deleted_at
  }
  user_weeks {
    uuid user_id PK
    date week_start PK "KST 월요일"
    uuid timetable_id FK
    bool meals_as_gap "그 주 틈 계산에 쓴 식사 설정 (10-23)"
    bool is_rest "쉬어가기 — 여기 한 곳만"
    bool adjust_dismissed "조정 제안 '그대로'"
    timestamptz reviewed_at
    int gap_minutes "그 주 틈 — 주 행 만들 때 계산, 확정 전엔 예외 바꿀 때 다시, 월 12:00 확정"
    int filled_minutes "확정 채운 시간 (틈을 넘으면 틈까지) — 채움률 순위"
    int streak "확정 연속"
    timestamptz finalized_at "월 12:00 크론"
  }
  push_subscriptions {
    uuid id PK
    uuid user_id FK
    text token UK "ExponentPushToken (10-19, 이전 endpoint+keys)"
    text platform "ios·android"
    timestamptz last_seen_at
  }
  notification_prefs {
    uuid user_id PK
    text kind PK "sunday_review·monday_gap·timer_nag·sunday_group·midweek_nudge (10-21 +2, midweek_nudge 는 기본 enabled=false)"
    bool enabled
    smallint weekday "0=월 … 6=일(KST), 타이머 null"
    smallint hour "정시, 타이머 null — 행이 없으면 kinds.ts 기본값(#29)"
  }
  notifications {
    uuid id PK
    uuid user_id FK
    text kind
    timestamptz send_at
    timestamptz expires_at "월요일 알림이 화요일에 가지 않게"
    text status "pending·sending·sent·canceled·failed"
    smallint attempts
    uuid record_id FK "타이머 알림만"
    timestamptz sent_at
    text last_error "마지막 실패 이유: DeviceNotRegistered, 타임아웃, no_device, expired…"
    timestamptz claimed_at "sending 으로 집은 시각 — 15분 넘으면 복구(#29)"
    timestamptz created_at
  }
  shift_codes {
    uuid id PK
    uuid user_id FK
    text code "D·E·N·OFF·직접"
    smallint work_start_min
    smallint work_end_min
    bool work_ends_next_day
    smallint sleep_start_min
    smallint sleep_end_min
    smallint sleep_day_offset "N 근무 → 다음 날 수면 = 1"
    smallint sort "보여 줄 순서"
    timestamptz archived_at "근무표가 가리켜 못 지운 코드(#31)"
    timestamptz created_at
  }
  week_shifts {
    uuid user_id PK
    date on_date PK
    uuid shift_code_id FK "RESTRICT — 가리키는 코드는 보관만"
  }
  week_exceptions {
    uuid id PK
    uuid user_id FK "CASCADE"
    date on_date "그 날 하루(KST)"
    smallint start_min "0 ≤ start < end ≤ 1440 (ck_week_exceptions_range)"
    smallint end_min
    text label "야근, 여행, 휴가 — 1~20자 (ck_week_exceptions_label)"
    bool removes "false 바빠요(틈 줄어듦) · true 비어요(틈 늘어남, 잠은 안 뺌)"
    timestamptz created_at
  }
  plans {
    uuid id PK
    uuid user_id FK "CASCADE"
    uuid challenge_id FK "CASCADE — 챌린지를 지우면 계획도"
    smallint weekday "0=월 … 6=일 (ck_plans_weekday)"
    smallint start_min "0 ≤ start < end ≤ 1440 (ck_plans_range)"
    smallint end_min
    date week_start "null = 매주 · 날짜 = 그 주(KST 월요일)만"
    timestamptz created_at
  }
  monthly_goals {
    uuid id PK
    uuid user_id FK
    date month
    text sentence "1~60자"
    int target "선택"
    text unit "minutes·count·null"
    uuid category_id FK
    timestamptz done_at "사용자가 '끝냈어요' 누른 시각"
    timestamptz created_at
  }
  suggestion_dismissals {
    uuid user_id PK
    text suggestion_key PK
    date week_start PK "KST 월요일 — 다음 주엔 다시 뜰 수 있음(#35)"
  }
  groups {
    uuid id PK
    uuid owner_id FK
    text name "1~20자 CHECK"
    text invite_code UK "난수 base32 10자"
    timestamptz created_at
    timestamptz closed_at
  }
  group_members {
    uuid group_id PK
    uuid user_id PK
    timestamptz joined_at
    timestamptz left_at
  }
  cheers {
    uuid id PK
    uuid from_user FK
    uuid to_user FK
    uuid to_member FK "그룹 카드에서 보내면 그 참여, 순위에서 보내면 null"
    text emoji
    date on_date "KST"
    timestamptz created_at
  }
  login_events {
    uuid id PK
    uuid user_id "누군지 모르는 실패(구글 토큰 불량·연결 코드 틀림)면 null. 막힘·탈퇴는 있음. FK 없음(10-25)"
    text result "success·fail"
    text reason "실패 이유 google_token·link_code·disabled·deleted, 성공이면 null"
    text client "X-Client: ios|android|web/<버전> (UA 대신, 10-25)"
    inet ip
    timestamptz created_at "90일 뒤 삭제"
  }
  admin_actions {
    uuid id PK
    uuid admin_id FK
    text action "disable_user·enable_user·change_role·withdraw_user·answer_inquiry·close_inquiry·resend_notification·cancel_notification"
    text target_type "user·inquiry·notification"
    uuid target_id
    jsonb detail "바꾸기 전·후 + 이유"
    timestamptz created_at "지우지 않음"
  }
  inquiries {
    uuid id PK
    uuid user_id FK
    text kind "bug·idea·other"
    text body
    text client "X-Client: ios|android|web/<버전> (app_version 대신, 10-26)"
    text user_agent "서버가 헤더로, 300자까지"
    text status "open·answered·closed"
    text answer
    uuid answered_by FK
    timestamptz answered_at
    timestamptz created_at
  }
  battles {
    uuid id PK
    uuid group_a FK
    uuid group_b FK "초대 중엔 null"
    date week_start "초대 중엔 null"
    text mode "avg·challenge"
    uuid challenge_a FK "mode=challenge일 때"
    uuid challenge_b FK
    text invite_code UK "대결 초대 링크 12자 — 수락·그만두기하면 null(#42)"
    text status "invited·accepted·done"
    numeric score_a "확정 — 팀원 평균 달성률(#43), 점수 없으면 null"
    numeric score_b
    timestamptz finalized_at
    timestamptz stopped_at "그만두기 — 이번 주까지, 다음 주 행 안 만듦"
    timestamptz created_at
  }
  cron_runs {
    text name PK "finalize_week·cleanup·dispatch(#29)"
    timestamptz last_run_at
    bool last_ok
  }
```

## 설계를 받치는 제약 (지금 확정 — 이게 없으면 설계가 성립 안 함)

| 제약 | 지키는 것 |
|---|---|
| `records`: `uq_records_running_timer` — `UNIQUE (user_id) WHERE ended_at IS NULL AND deleted_at IS NULL` | 한 사람당 켜진 타이머 하나 |
| `records`: `uq_records_user_id_client_event_id` — `UNIQUE (user_id, client_event_id)` | 오프라인 재전송해도 한 번만 저장 |
| `records`: `fk_records_member_id_user_id` — `(member_id, user_id)` → `challenge_members (id, user_id)` 복합 FK | 기록의 주인과 참여의 주인이 같음 |
| `records`: `ck_records_range` — `CHECK (ended_at IS NULL OR (ended_at >= started_at AND ended_at - started_at <= interval '24 hours'))` · `ck_records_qty`(`qty >= 1`) · `ck_records_source`(tap·plus·timer·edit) | 0분(습관)은 허용, 이상한 길이는 거절. 켜진 타이머(ended_at null)는 통과 |
| `records`: `idx_records_member_id_started_at` · `idx_records_user_id_ended_at` | 챌린지별 진행 · 사람별 주 목록 (10-26) |
| `member_periods`: `uq_member_periods_member_id_period_start` · `ck_member_periods_target`(`target >= 0`) | 같은 기간 목표 하나 |
| `challenge_members`: `uq_challenge_members_challenge_id_user_id` | 중복 참여 없음 |
| `challenges`: `ck_challenges_scope_group` — `CHECK ((scope='group') = (group_id IS NOT NULL))` | 그룹 챌린지만 그룹을 가짐 |
| `categories`: 부분 유니크 2개 — `uq_categories_top_name (user_id, name) WHERE parent_id IS NULL`, `uq_categories_sub_name (user_id, parent_id, name) WHERE parent_id IS NOT NULL` + 복합 FK `fk_categories_user_id_parent_id` `(user_id, parent_id)` → `uq_categories_user_id_id` `(user_id, id)` | 같은 이름 중복 없음, 남의 대분류 밑에 못 붙임 (10-20: NULLS NOT DISTINCT를 TypeORM이 표현 못 해서 같은 뜻의 부분 인덱스 2개로) |
| `cheers`: 부분 유니크 2개 — `uq_cheers_member_daily (from_user, to_member, emoji, on_date) WHERE to_member IS NOT NULL`, `uq_cheers_person_daily (from_user, to_user, emoji, on_date) WHERE to_member IS NULL` · `ck_cheers_emoji`(👏·🔥·💪·❤️) · `ck_cheers_not_self`(`from_user <> to_user`) · `idx_cheers_to_user_on_date` | 같은 대상에게 같은 이모지 하루 한 번 (챌린지 응원과 사람 응원은 따로). 10-20: NULLS NOT DISTINCT 대신. 이모지 4개만, 나에게 못 보냄, 받은 응원 조회 (11-04 #124) |
| `notifications`: `uq_notifications_user_kind_send_at` — `UNIQUE (user_id, kind, send_at)` · `ck_notifications_kind`(5종) · `ck_notifications_status`(pending·sending·sent·canceled·failed) · `idx_notifications_status_send_at (status, send_at)` · `idx_notifications_record_id` | 같은 알림 두 번 안 쌓임, 종류·상태는 코드 목록 밖 값 못 들어옴, 발송 크론이 상태+시각으로 집음 (11-04 #124) |
| `notification_prefs`: `ck_notification_prefs_kind`(5종) · `ck_notification_prefs_time`(`weekday` null 또는 0~6, `hour` null 또는 0~23) | 알림 종류·요일·정시 범위 (11-04 #124) |
| `push_subscriptions`: `uq_push_subscriptions_token` · `ck_push_subscriptions_platform`(ios·android) · `idx_push_subscriptions_user_id` | 기기 토큰 하나 = 구독 하나 (11-04 #124) |
| `users`: `ck_users_role` — `CHECK (role IN ('user','admin'))` · `uq_users_google_sub` · `uq_users_nickname` | 관리자 구분, 구글 계정 하나 = 사람 하나, 닉네임 겹침 없음 |
| `timetables`: `uq_timetables_default_user (user_id) WHERE is_default AND archived_at IS NULL` · `idx_timetables_user_id` | 보관 안 된 기본 시간표는 늘 하나 (10-21) |
| `timetable_blocks`: `ck_timetable_blocks_weekday`(0~6) · `ck_timetable_blocks_range`(start 0~1439, end>start, end≤2880, 길이≤1440) · `ck_timetable_blocks_kind`(5종) · `idx_timetable_blocks_timetable_id` | 분 범위·요일·종류 |
| `user_weeks`: `fk_user_weeks_timetable_id` ON DELETE NO ACTION | 시간표가 보관돼도 그 주 행은 그대로 |
| `login_events`: `idx_login_events_created_at_id (created_at, id)` · `idx_login_events_user_id` | 커서 정렬 · 사람별 조회 (10-25) |
| `admin_actions`: `idx_admin_actions_target_type_target_id` | 대상별 조회 (10-25) |
| `battles`: `ck_battles_accepted` — `CHECK (status='invited' OR (group_b IS NOT NULL AND week_start IS NOT NULL AND group_b <> group_a))` · `ck_battles_invited` — `CHECK (status <> 'invited' OR (group_b IS NULL AND week_start IS NULL))` · `ck_battles_challenge` — `CHECK (mode='avg' OR challenge_a IS NOT NULL)` · `ck_battles_status`(invited·accepted·done) · `ck_battles_mode`(avg·challenge) · `uq_battles_invite_code` · 부분 유니크 `uq_battles_group_a_week (group_a, week_start) WHERE week_start IS NOT NULL AND stopped_at IS NULL` · `idx_battles_group_a` · `idx_battles_group_b` | 자기 팀과 대결 없음(수락 뒤), 초대 중에만 상대 칸·주 비움, 챌린지 모드는 a팀 챌린지 필수(b팀 것은 수락 때 서버가 채움, DB 는 안 막음), 확정 크론이 같은 a팀·주 줄을 두 번 안 만듦 — 그만둔 줄은 빼서 같은 주에 새 대결 가능 (11-04 #124) |
| `inquiries`: `ck_inquiries_kind`(bug·idea·other) · `ck_inquiries_status`(open·answered·closed) · `idx_inquiries_user_id_created_at_id` · `idx_inquiries_status_created_at_id` | 문의 종류 3개·상태 3개, 내 문의·상태별 커서 (10-26) |
| `challenges`: `ck_challenges_when_hint` — `CHECK (when_hint IS NULL OR when_hint IN ('commute','lunch','evening','weekend'))` · `ck_challenges_measure`(3종) · `ck_challenges_period`(week·month) · `ck_challenges_scope`(solo·group) · `idx_challenges_owner_id` | 언제 = 틈 묶음 이름과 맞춤. 측정·기간은 코드 목록 밖 값 못 들어옴 (10-25) |
| `challenge_members`: `UNIQUE (id, user_id)` · `idx_challenge_members_user_id` | records 복합 FK 의 대상 (10-25) |
| `member_periods`: `ck_member_periods_min_session`(`min_session_minutes IS NULL OR BETWEEN 1 AND 1440`) · `ck_member_periods_outcome`(`outcome IS NULL OR IN ('carry','stop')`) | 1회 최소는 하루 안, 회고 결과는 둘 중 하나 (10-25) |
| `shift_codes`: `ck_shift_codes_code`(1~4자) · `ck_shift_codes_work`(둘 다 null 또는 시작 0~1439·끝 0~1440·시작≠끝) · `ck_shift_codes_sleep`(둘 다 null 또는 시작 0~1439 < 끝 1~1440) · `ck_shift_codes_offset`(`sleep_day_offset` 0~1) · `idx_shift_codes_user_id` | 근무·잠 분 범위, 근무 없는 코드(OFF)는 null (11-04 #124) |
| `monthly_goals`: `ck_monthly_goals_month`(1일) · `ck_monthly_goals_sentence`(1~60자) · `ck_monthly_goals_target`(`target`·`unit` 둘 다 null 또는 `target > 0` + unit 있음) · `ck_monthly_goals_unit`(minutes·count·null) · `idx_monthly_goals_user_id_month` | 달 = 1일, 숫자는 단위와 짝 (11-04 #124) |
| `groups`: `ck_groups_name`(1~20자) · `uq_groups_invite_code` / `group_members`: `idx_group_members_user_id` | 그룹 이름 길이, 초대 코드 겹침 없음 (11-04 #124) |
| `suggestion_dismissals`: `ck_suggestion_dismissals_key`(1~80자) | 제안 키 길이 (11-04 #124) |
| FK 지울 때 (ON DELETE) | **CASCADE**: 사람(`users`)을 가리키는 `user_id` FK 전부(timetables·categories·challenge_members·records·plans·user_weeks·week_exceptions·shift_codes·week_shifts·monthly_goals·suggestion_dismissals·group_members·push_subscriptions·notification_prefs·notifications·inquiries), `challenges.owner_id`, `cheers.from_user`·`to_user`. 위 행 따라: timetable_blocks(시간표)·challenge_members(챌린지)·member_periods(참여)·records(참여, 복합 FK)·group_members(그룹)·`cheers.to_member`(참여)·`battles.group_a`·`group_b`(그룹)·`notifications.record_id`(기록). **SET NULL**: `challenges.category_id`·`monthly_goals.category_id`(카테고리가 없어져도 남음) · `member_periods.monthly_goal_id`(월 목표를 지워도 기간은 남음) · `battles.challenge_a`·`challenge_b`. **RESTRICT**: `week_shifts.shift_code_id`(근무표가 가리키는 코드는 보관만). **NO ACTION**: `groups.owner_id`(주인 넘기기 #41) · `challenges.group_id` · `admin_actions.admin_id`·`inquiries.answered_by`(관리자 기록은 지우지 않음) · `user_weeks.timetable_id` · `fk_categories_user_id_parent_id`. FK 없음: `login_events.user_id`. 탈퇴는 users 행을 안 지우고 `deleted_at`(아래 '탈퇴') (11-04 #124) |

나머지 조회용 인덱스는 그 테이블 때 붙인다(예: notifications 는 부분 인덱스가 아니라 `idx_notifications_status_send_at (status, send_at)` 전체 인덱스, 11-04 #124).

## 이름 규칙 (2026-10-20, TypeORM 이름 변환 규칙으로 강제)

| 대상 | 규칙 | 예 |
|---|---|---|
| 테이블·칼럼 | snake_case (코드는 camelCase) | `challenge_members.joined_at` ↔ `joinedAt` |
| PK | `pk_<테이블>` | `pk_records` |
| FK | `fk_<테이블>_<칼럼들>` | `fk_records_member_id_user_id` |
| 유니크 | `uq_<테이블>_<칼럼들>` 또는 뜻이 드러나는 이름 | `uq_records_user_id_client_event_id`, `uq_records_running_timer` |
| 인덱스 | `idx_<테이블>_<칼럼들>` | `idx_records_member_id_started_at` |
| CHECK | `ck_<테이블>_<뜻>` | `ck_records_range` |
| plans | `ck_plans_range` CHECK (start_min >= 0 AND start_min < end_min AND end_min <= 1440), `ck_plans_weekday` CHECK (weekday BETWEEN 0 AND 6), `idx_plans_user_id_week_start`, `fk_plans_user_id` · `fk_plans_challenge_id` ON DELETE CASCADE (12-04 #207). records 모듈 소유. 틈 · 채움 · 확정 숫자에는 안 들어감 — 겹침은 서버가 저장 때 본다(409 `PLAN_OVERLAP`) |
| week_exceptions | `ck_week_exceptions_range` CHECK (start_min >= 0 AND start_min < end_min AND end_min <= 1440), `ck_week_exceptions_label` CHECK (char_length(label) BETWEEN 1 AND 20), `idx_week_exceptions_user_id_on_date`, `fk_week_exceptions_user_id` ON DELETE CASCADE (11-02 #30) |

- 에러 로그의 제약 이름만 보고 어떤 규칙에 걸렸는지 안다. 서버는 이 이름으로 DB 에러를 API 에러 코드로 바꾼다(예: `uq_records_running_timer` → `TIMER_RUNNING`).
- PK uuid는 Postgres 내장 `gen_random_uuid()` (확장 없이).
- ORM은 TypeORM 1.1 (인프라 문서). `synchronize`는 어디서든 끄고, 변경은 마이그레이션 파일로만.

## 규칙 (코드에서 지킬 것)

**시간**
- 저장은 UTC `timestamptz`. 주·날짜 계산은 항상 `Asia/Seoul` — 함수 하나(`kstWeekStart`)로만.
- 시간표·근무 시각은 "KST 분(0~1440)"으로 저장해 24:00/00:00 혼동을 없앤다.
- 시간표 블록도 자정을 넘으면 **1행**(`end_min` 최대 2880, 길이 1440 이하). 일요일 밤은 다음 주 월요일로 넘어가고, 계산 때 요일 경계로 자른다(기록과 같은 원칙). 겹침은 앱에서만 막고(식사 ↔ 사용자 고정 일정·출퇴근, 쉬기·쉬는 날 ↔ 무엇이든 허용), 계산이 한 번만 센다.
- 같은 사람의 시간표 쓰기(첫 시간표 · 기본 바꾸기 · 지우기)는 `users` 행 `FOR UPDATE`로 한 줄로 세운다 — 보관 안 된 기본 시간표는 늘 하나.
- 기록 시각이 서버 시각보다 2분 넘게 미래면 거절(시계 틀린 폰).

**기록**
- 자정·주를 넘는 기록은 **1행 그대로 저장**. 합계는 집계할 때 기간 경계로 잘라 계산한다.
- **횟수는 끝난 시각이 속한 날·주에 1회**(정한 규칙). "1회 최소 시간"은 기록 전체 길이로 판정.
- 타이머 끄기: `UPDATE … SET ended_at=$t WHERE id=$1 AND ended_at IS NULL RETURNING` — 두 기기가 동시에 꺼도 먼저 온 쪽만.
- 기록 API는 `member_id`를 받지 않는다. 서버가 (challenge_id, 로그인한 사람)으로 찾는다(남의 기록 쓰기 방지).

**주·기간**
- `member_periods`·`user_weeks` 행은 필요할 때 만든다(조회·기록·확정 때 get-or-create, `ON CONFLICT DO NOTHING`).
- **월요일 12:00 KST 크론이 지난주를 한 번만 확정**(합계는 `coalesce(records.changed_at, created_at) <= 월 12:00`인 것만 — 크론이 늦게 돌아도 같은 결과, 마감 뒤에 끈 타이머·고친 기록도 빠짐 #124): 틈·달성률·연속·팀 점수 저장, `best_streak` 갱신. 그 뒤에 올라온 기록은 개인 통계에만 들어가고 확정 숫자는 그대로.
- **쉬어가기**: `user_weeks.is_rest` 한 곳. 주 챌린지는 그 주 보류, **월 챌린지는 쉬는 주만큼 목표를 줄여** 계산(예: 4주 중 1주 쉼 → 75%)(정한 규칙).
- 다음 주로 넘긴 양은 저장하지 않고 `outcome='carry'`와 지난 기간 숫자로 계산.
- 시간표를 고치면 새 `timetables` 행. 이번 주 `user_weeks.timetable_id`는 그대로라 "다음 주부터" 반영.

**같이**
- 팀 점수: 대결 만들 때 **평균 모드(그룹 챌린지 전부 평균, 기본)** 또는 **챌린지 지정 모드** 중 하나(정한 규칙). 멤버 달성률은 100%에서 멈추고 쉬는 사람은 빠진다.
- 그룹 화면은 "합계만 돌려주는 쿼리 하나"로만 읽는다. 기록 시각·다른 챌린지는 절대 안 나감.
- 그룹 나가기: `left_at` 기록. 계속하고 싶으면 혼자 챌린지를 새로 만들어 이어감. 지난 기록은 그룹 쪽에 남는다(확정된 평균이 안 바뀜).
- 정원 10명: 참여할 때 `groups` 행을 `FOR UPDATE`로 잠그고 센다(`left_at IS NULL` 만). 만든 직후 1명은 허용, 11번째를 막음. 나갔던 사람이 다시 오면 `group_members` 같은 행의 `left_at` 을 비워 되살린다. 챌린지 참여는 그 사람이 다시 참여하는 챌린지만 같은 `challenge_members` 행을 되살린다(지난 기록이 그 참여에 매달려서, 나머지는 자동으로 안 돌아옴 — #38 11-02). `groups.owner_id` FK 는 NO ACTION — 주인 넘기기는 #41.
- **개인 순위**: 채움률 = 채운 시간(겹침 합침, `range_agg`) ÷ `user_weeks.gap_minutes`, 100%에서 멈춤. 친구 = **지금** 같은 그룹(`left_at IS NULL`)에 있는 사람. `hide_from_ranking`은 목록·인원 수 모두에서 뺀다. 순위 테이블은 따로 두지 않는다.
- **그룹 = 모임.** 그 안에서 각자 자기 챌린지를 걸 수도 있고(챌린지 여러 개 → 같은 group_id, 참여 1명씩), 하나를 같이 할 수도 있다(챌린지 1개 → 참여 여러 명). 친구 테이블은 따로 두지 않는다(관계는 그룹으로만).
- 그룹 챌린지 참여자는 그 그룹 멤버여야 한다 — 앱에서 검사 + 테스트(DB 복합 FK는 구조가 무거워져서 안 씀).
- 그룹 나가기는 한 트랜잭션: `group_members.left_at` + 그 그룹 챌린지들의 `challenge_members.left_at`. 주인이 나가면 남은 사람(탈퇴 안 한, `joined_at` 순) 첫 사람이 `owner_id` — 내가 만든 그 그룹 챌린지의 `challenges.owner_id` 도 같이. 아무도 안 남으면 `closed_at`. 탈퇴도 같은 정리를 한 트랜잭션에서(#41, 11-02). 새 주인을 고를 때 탈퇴 중인 사람은 `FOR KEY SHARE … SKIP LOCKED` 로 건너뜀(동시 탈퇴 교착 방지), 그룹 챌린지 만들기·참여는 그룹 행 `FOR SHARE` 로 나가기와 차례를 세움. #41 전 탈퇴자는 마이그레이션 `CleanupWithdrawnGroupMembers` 로 정리.
- 대결 초대: `battles.invite_code` 링크 → 상대 그룹 주인이 수락하면 다음 주부터. 초대 중 행은 `group_b`·`week_start`·`challenge_b`가 null.
- **대결은 매주 이어진다**: 확정 크론이 `done`이 된 대결마다 같은 조합(그룹·mode·챌린지)으로 다음 주 행을 `accepted`로 만든다. 단 `stopped_at`이 있으면 안 만든다(그만두기 = 이번 주까지). "3승 1패"·월 순위는 같은 조합의 행을 모아 계산.
- **챌린지 단위 초대**: 그룹 초대 링크에 `?c=<challenge_id>`를 붙인다(저장 안 함). 가입 후 그 챌린지 참여 화면으로 보냄. 그룹 초대 = 챌린지 초대로 통일.
- **초대 띠 '괜찮아요'**: `suggestion_dismissals`에 `invite:<challenge_id>` + 그 주로 저장 → 그 주만 숨김.

**틈 묶음**
- 묶음 이름(출퇴근·저녁·주말·그 밖, 10-23)은 그 주 틈 구간에서 **규칙으로 계산**하고 저장하지 않는다. `challenges.when_hint`는 그 코드 목록에서 고른다(9번 "지금 출퇴근 틈" 매칭용). 13번 '언제 할까요' 칩(출퇴근·저녁·주말·아무 때나 = null, 11-05 #124). `lunch` 는 묶음에 없어 앱이 고르지 않음(CHECK 는 그대로 — 추가만)
- 월 목표 숫자의 단위 글자("10곳")는 칸 없이 `sentence`에 둔다. `unit`은 minutes·count·null 그대로.

**알림**
- 크론(1시간): `send_at <= now() AND (expires_at IS NULL OR expires_at > now())`인 pending을 `FOR UPDATE SKIP LOCKED`로 집어 `sending`으로 바꾸고 보낸다. 늦게 돌아도 밀린 것을 따라잡는다.
- 타이머 알림은 켠 뒤 2시간·4시간에 **최대 2번**. 보내기 직전에 `ended_at IS NULL`을 다시 확인한다.
- 보내다 실패하면 `attempts`+1, `last_error`에 이유. 크론은 돌 때마다 `cron_runs`에 `last_run_at`·`last_ok`를 남긴다("보낼 게 없음"과 "크론이 죽음" 구분).
- Expo Push 응답이 `DeviceNotRegistered`면 그 토큰 구독 삭제.

**어드민**
- 관리자는 `users.role='admin'`. 관리자 API는 전부 role 검사 + `admin_actions`에 기록(바꾸기 전·후).
- 관리자 화면(MVP 최소): 사용자 목록, 문의 답변, 로그인 기록, 알림 큐(28번 — 다시 보내기·취소, #29). 크론 상태는 26번 위 카드(`GET /admin/crons`)와 28번 발송 크론 줄. `admin_actions`를 보는 화면은 없음(DB 직접 조회, 일부러 비움).
- 로그인 막기: `users.disabled_at`. 인증 가드가 요청마다 확인. 탈퇴(`deleted_at`)와 섞지 않는다.
- 마지막 접속: 인증 가드가 `last_seen_at`이 오늘(KST) 전이면 그때만 갱신(하루 1번 쓰기).
- 관리자도 남의 기록 시각·내용은 기본으로 안 본다(합계만). 문의 처리에 필요할 때만, 그 열람도 `admin_actions`에 남긴다.
- `login_events`는 90일 뒤 정리(들어감, 0.5GB 아끼기). 보낸·취소·실패 알림 30일도 정리(11-04 #29). 지운 기록(`deleted_at`)은 30일 뒤 정리 크론이 실제로 지운다(11-04 #124). 같은 clientEventId 가 그 뒤 다시 와도 '지난 주보다 옛날'이라 400.

**탈퇴**
- `DELETE /me` → admin `AccountService.withdraw` 한 트랜잭션(#90): users 행 잠금 → `token_version` +1(접속 차단) · `name`·`email`·`types`·`custom_type` 비움 · 닉네임 `'나간 사람 {id}'`(unique 라 id 를 붙임, 화면엔 "나간 사람") · `deleted_at` → 그룹 나가기(그룹 챌린지 참여 끊기, 주인이면 남은 사람 `joined_at` 첫 사람에게, 없으면 `closed_at`) → records 전부 DELETE(켜진 타이머 포함, 타이머 알림은 FK 따라) · plans DELETE(#207) → suggestion_dismissals DELETE, 혼자 챌린지·닫힌 그룹 챌린지는 이름 '(탈퇴)'·`category_id` null·보관 → monthly_goals DELETE(기간 연결은 SET NULL) → notifications·push_subscriptions·notification_prefs DELETE → categories DELETE → week_exceptions·week_shifts DELETE → timetable_blocks DELETE · timetables 이름 가림('(탈퇴 id 앞 8자)') · shift_codes DELETE → 문의 본문 '(탈퇴)'·`client`·`user_agent` null(답변은 남김). 남는 것: users 행(이름 없음), user_weeks·member_periods 확정 숫자, 열린 그룹의 그룹 챌린지 이름, login_events(90일 정리) (11-04 #124)
- 일부러 비움: 카테고리 순서 바꾸기(`sort` = 만든 순서), 알림 요일 바꾸기(`weekday` 고정값) — MVP 화면 없음, 칸은 나중을 위해 유지.
