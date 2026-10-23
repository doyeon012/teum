# 틈 ERD (2026-10-19 v2.2)

> Postgres 15+. 스토리보드 30화면 + 정책 13개 기준.
> v2.3(10-20): 이름 규칙, 부분 유니크로 NULLS NOT DISTINCT 대체(TypeORM). v2.2(10-19): Expo 전환(푸시 구독 = Expo 토큰, `installed` 삭제) + 개인 순위 칸 3개. 핵심 6개 도연 확인.
> v2.1: 스토리보드↔ERD 불일치 19개 처리(`docs/화면별데이터.md`) — 칸 9개 + `cron_runs` 추가, 대결 매주 이어짐 규칙.
> v1 초안을 Codex 리뷰 + Claude 반대편 4관점(판정·실용·기획QA·운영보안)으로 검토해 고친 판. 논쟁 기록은 아래 "v1에서 바뀐 것".
> 원칙: **그 주(그 달)의 숫자는 그때 확정해서 남긴다** — 나중에 시간표·목표·기록을 고쳐도 지난 회고와 팀 점수가 바뀌지 않게.

## 테이블 25개 — 만드는 순서대로

| 단계 | 테이블 | 개수 |
|---|---|---|
| ① 혼자 쓰기 | users, timetables, timetable_blocks, categories, challenges, challenge_members, member_periods, records, user_weeks | 9 |
| ① 어드민 | login_events, admin_actions, inquiries, cron_runs (+ `users.role`·`disabled_at`·`last_seen_at`) | 4 |
| ③ 알림 | push_subscriptions, notification_prefs, notifications | 3 |
| ④ 틈 변화·월간 | shift_codes, week_shifts, week_exceptions, monthly_goals, suggestion_dismissals | 5 |
| ⑤ 그룹 | groups, group_members, cheers | 3 |
| ⑥ 팀 대결 | battles | 1 |

뒤 단계 테이블은 그 단계에서 빈 테이블로 추가한다. ①의 13개는 나중에 넣으면 과거 데이터(목표·확정 숫자·로그인 기록)를 되살릴 수 없어서 처음부터 넣는다.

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
  challenge_members ||--o{ records : ""
  users ||--o{ records : "타이머 하나 제약용"
  users ||--o{ user_weeks : "주마다 1행"
  timetables o|--o{ user_weeks : "그 주에 쓴 시간표"
  users ||--o{ shift_codes : ""
  users ||--o{ week_shifts : ""
  users ||--o{ week_exceptions : ""
  users ||--o{ monthly_goals : ""
  users ||--o{ suggestion_dismissals : ""
  users ||--o{ push_subscriptions : ""
  users ||--o{ notification_prefs : ""
  users ||--o{ notifications : ""
  users ||--o{ login_events : ""
  users ||--o{ admin_actions : "관리자"
  users ||--o{ inquiries : "문의한 사람"
  groups ||--o{ group_members : ""
  users ||--o{ group_members : ""
  groups ||--o{ battles : "a팀 / b팀"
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
    text_arr types "worker·student·shift·parent·freelancer·custom"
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
    text kind "sleep·meal·fixed"
    text label
  }
  categories {
    uuid id PK
    uuid user_id FK "NOT NULL"
    uuid parent_id FK "null=대분류, 같은 사람 것만"
    text name
    bool hidden "지우지 않고 숨김"
    smallint sort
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
    uuid group_id FK "scope=group일 때만"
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
    int original_target "조정 전"
    timestamptz adjusted_at
    int gap_at_adjust "조정할 때 틈(분)"
    uuid monthly_goal_id FK "월 목표 연결(개인)"
    text outcome "carry·stop·null"
    numeric achieved_rate "확정 달성률(0~1)"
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
    int rev "오프라인 수정 충돌: 큰 값이 이김"
    timestamptz created_at
    timestamptz deleted_at
  }
  user_weeks {
    uuid user_id PK
    date week_start PK "KST 월요일"
    uuid timetable_id FK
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
    smallint weekday
    smallint hour "정시"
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
    text last_error "마지막 실패 이유: DeviceNotRegistered, 타임아웃…"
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
  }
  week_shifts {
    uuid user_id PK
    date on_date PK
    uuid shift_code_id FK
  }
  week_exceptions {
    uuid id PK
    uuid user_id FK
    date on_date
    smallint start_min
    smallint end_min
    text label "야근, 여행"
    bool removes "true=빼기(틈 늘어남)"
  }
  monthly_goals {
    uuid id PK
    uuid user_id FK
    date month
    text sentence
    int target "선택"
    text unit "minutes·count·null"
    uuid category_id FK
    timestamptz done_at "사용자가 '끝냈어요' 누른 시각"
  }
  suggestion_dismissals {
    uuid user_id PK
    text suggestion_key PK
    date week_start PK
  }
  groups {
    uuid id PK
    uuid owner_id FK
    text name
    text invite_code UK "난수 base32 10자+"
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
  }
  login_events {
    uuid id PK
    uuid user_id FK "실패면 null"
    text result "success·fail"
    text reason "실패 이유, 성공이면 null"
    text user_agent
    inet ip
    timestamptz created_at "90일 뒤 삭제"
  }
  admin_actions {
    uuid id PK
    uuid admin_id FK
    text action "answer_inquiry·resend_notification·disable_user…"
    text target_type
    uuid target_id
    jsonb detail "바꾸기 전·후"
    timestamptz created_at "지우지 않음"
  }
  inquiries {
    uuid id PK
    uuid user_id FK
    text kind "bug·idea·other"
    text body
    text app_version
    text user_agent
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
    text invite_code UK "대결 초대 링크"
    text status "invited·accepted·done"
    numeric score_a "확정"
    numeric score_b
    timestamptz finalized_at
    timestamptz stopped_at "그만두기 — 이번 주까지, 다음 주 행 안 만듦"
  }
  cron_runs {
    text name PK "finalize_week·send_notifications…"
    timestamptz last_run_at
    bool last_ok
  }
```

## 설계를 받치는 제약 (지금 확정 — 이게 없으면 설계가 성립 안 함)

| 제약 | 지키는 것 |
|---|---|
| `records`: `UNIQUE (user_id) WHERE ended_at IS NULL AND deleted_at IS NULL` | 한 사람당 켜진 타이머 하나 |
| `records`: `UNIQUE (user_id, client_event_id)` | 오프라인 재전송해도 한 번만 저장 |
| `records (member_id, user_id)` → `challenge_members (id, user_id)` 복합 FK | 기록의 주인과 참여의 주인이 같음 |
| `records`: `CHECK (ended_at >= started_at)`, `CHECK (ended_at - started_at <= interval '24 hours')`, `qty >= 1` | 0분(습관)은 허용, 이상한 길이는 거절 |
| `member_periods`: `UNIQUE (member_id, period_start)`, `CHECK (target >= 0)` | 같은 기간 목표 하나 |
| `challenge_members`: `UNIQUE (challenge_id, user_id)` | 중복 참여 없음 |
| `challenges`: `CHECK ((scope='group') = (group_id IS NOT NULL))` | 그룹 챌린지만 그룹을 가짐 |
| `categories`: 부분 유니크 2개 — `uq_categories_top_name (user_id, name) WHERE parent_id IS NULL`, `uq_categories_sub_name (user_id, parent_id, name) WHERE parent_id IS NOT NULL` + `(user_id, parent_id)` → `(user_id, id)` 복합 FK | 같은 이름 중복 없음, 남의 대분류 밑에 못 붙임 (10-20: NULLS NOT DISTINCT를 TypeORM이 표현 못 해서 같은 뜻의 부분 인덱스 2개로) |
| `cheers`: 부분 유니크 2개 — `uq_cheers_member_daily (from_user, to_member, emoji, on_date) WHERE to_member IS NOT NULL`, `uq_cheers_person_daily (from_user, to_user, emoji, on_date) WHERE to_member IS NULL` | 같은 대상에게 같은 이모지 하루 한 번 (챌린지 응원과 사람 응원은 따로). 10-20: NULLS NOT DISTINCT 대신 |
| `notifications`: `UNIQUE (user_id, kind, send_at)` | 같은 알림 두 번 안 쌓임 |
| `users`: `CHECK (role IN ('user','admin'))` | 관리자 구분 |
| `battles`: `CHECK (group_a <> group_b)`, `UNIQUE (LEAST(group_a,group_b), GREATEST(group_a,group_b), week_start)`, `CHECK (status='invited' OR (group_b IS NOT NULL AND week_start IS NOT NULL))`, `CHECK (mode='avg' OR status='invited' OR (challenge_a IS NOT NULL AND challenge_b IS NOT NULL))` | 자기 팀과 대결 없음, 같은 대결 중복 없음, 초대 중에만 상대 칸 비움 |
| `inquiries`: `CHECK (kind IN ('bug','idea','other'))` | 문의 종류 3개 |
| `challenges`: `CHECK (when_hint IN ('commute','lunch','evening','weekend'))` (null 허용) | 언제 = 틈 묶음 이름과 맞춤 |

나머지 조회용 인덱스는 3단계 DDL 때 (records(member_id, started_at), notifications(send_at) WHERE status='pending' 등).

## 이름 규칙 (2026-10-20, TypeORM 이름 변환 규칙으로 강제)

| 대상 | 규칙 | 예 |
|---|---|---|
| 테이블·칼럼 | snake_case (코드는 camelCase) | `challenge_members.joined_at` ↔ `joinedAt` |
| PK | `pk_<테이블>` | `pk_records` |
| FK | `fk_<테이블>_<칼럼들>` | `fk_records_member_id_user_id` |
| 유니크 | `uq_<테이블>_<칼럼들>` 또는 뜻이 드러나는 이름 | `uq_records_user_id_client_event_id`, `uq_records_active_user` |
| 인덱스 | `idx_<테이블>_<칼럼들>` | `idx_records_member_id_started_at` |
| CHECK | `ck_<테이블>_<뜻>` | `ck_records_ended_after_started` |

- 에러 로그의 제약 이름만 보고 어떤 규칙에 걸렸는지 안다. 서버는 이 이름으로 DB 에러를 API 에러 코드로 바꾼다(예: `uq_records_active_user` → `TIMER_RUNNING`).
- PK uuid는 Postgres 내장 `gen_random_uuid()` (확장 없이).
- ORM은 TypeORM 1.1 (인프라 문서). `synchronize`는 어디서든 끄고, 변경은 마이그레이션 파일로만.

## 규칙 (코드에서 지킬 것)

**시간**
- 저장은 UTC `timestamptz`. 주·날짜 계산은 항상 `Asia/Seoul` — 함수 하나(`kstWeekStart`)로만.
- 시간표·근무 시각은 "KST 분(0~1440)"으로 저장해 24:00/00:00 혼동을 없앤다.
- 시간표 블록도 자정을 넘으면 **1행**(`end_min` 최대 2880, 길이 1440 이하). 일요일 밤은 다음 주 월요일로 넘어가고, 계산 때 요일 경계로 자른다(기록과 같은 원칙). 겹침은 앱에서만 막고, 계산이 한 번만 센다.
- 기록 시각이 서버 시각보다 2분 넘게 미래면 거절(시계 틀린 폰).

**기록**
- 자정·주를 넘는 기록은 **1행 그대로 저장**. 합계는 집계할 때 기간 경계로 잘라 계산한다.
- **횟수는 끝난 시각이 속한 날·주에 1회**(정한 규칙). "1회 최소 시간"은 기록 전체 길이로 판정.
- 타이머 끄기: `UPDATE … SET ended_at=$t WHERE id=$1 AND ended_at IS NULL RETURNING` — 두 기기가 동시에 꺼도 먼저 온 쪽만.
- 기록 API는 `member_id`를 받지 않는다. 서버가 (challenge_id, 로그인한 사람)으로 찾는다(남의 기록 쓰기 방지).

**주·기간**
- `member_periods`·`user_weeks` 행은 필요할 때 만든다(조회·기록·확정 때 get-or-create, `ON CONFLICT DO NOTHING`).
- **월요일 12:00 KST 크론이 지난주를 한 번만 확정**(합계는 `records.created_at <= 월 12:00`인 것만 — 크론이 늦게 돌아도 같은 결과): 틈·달성률·연속·팀 점수 저장, `best_streak` 갱신. 그 뒤에 올라온 기록은 개인 통계에만 들어가고 확정 숫자는 그대로.
- **쉬어가기**: `user_weeks.is_rest` 한 곳. 주 챌린지는 그 주 보류, **월 챌린지는 쉬는 주만큼 목표를 줄여** 계산(예: 4주 중 1주 쉼 → 75%)(정한 규칙).
- 다음 주로 넘긴 양은 저장하지 않고 `outcome='carry'`와 지난 기간 숫자로 계산.
- 시간표를 고치면 새 `timetables` 행. 이번 주 `user_weeks.timetable_id`는 그대로라 "다음 주부터" 반영.

**같이**
- 팀 점수: 대결 만들 때 **평균 모드(그룹 챌린지 전부 평균, 기본)** 또는 **챌린지 지정 모드** 중 하나(정한 규칙). 멤버 달성률은 100%에서 멈추고 쉬는 사람은 빠진다.
- 그룹 화면은 "합계만 돌려주는 쿼리 하나"로만 읽는다. 기록 시각·다른 챌린지는 절대 안 나감.
- 그룹 나가기: `left_at` 기록. 계속하고 싶으면 혼자 챌린지를 새로 만들어 이어감. 지난 기록은 그룹 쪽에 남는다(확정된 평균이 안 바뀜).
- 정원 10명: 참여할 때 `groups` 행을 `FOR UPDATE`로 잠그고 센다.
- **개인 순위**: 채움률 = 채운 시간(겹침 합침, `range_agg`) ÷ `user_weeks.gap_minutes`, 100%에서 멈춤. 친구 = **지금** 같은 그룹(`left_at IS NULL`)에 있는 사람. `hide_from_ranking`은 목록·인원 수 모두에서 뺀다. 순위 테이블은 따로 두지 않는다.
- **그룹 = 모임.** 그 안에서 각자 자기 챌린지를 걸 수도 있고(챌린지 여러 개 → 같은 group_id, 참여 1명씩), 하나를 같이 할 수도 있다(챌린지 1개 → 참여 여러 명). 친구 테이블은 따로 두지 않는다(관계는 그룹으로만).
- 그룹 챌린지 참여자는 그 그룹 멤버여야 한다 — 앱에서 검사 + 테스트(DB 복합 FK는 구조가 무거워져서 안 씀).
- 그룹 나가기는 한 트랜잭션: `group_members.left_at` + 그 그룹 챌린지들의 `challenge_members.left_at`.
- 대결 초대: `battles.invite_code` 링크 → 상대 그룹 주인이 수락하면 다음 주부터. 초대 중 행은 `group_b`·`week_start`·`challenge_b`가 null.
- **대결은 매주 이어진다**: 확정 크론이 `done`이 된 대결마다 같은 조합(그룹·mode·챌린지)으로 다음 주 행을 `accepted`로 만든다. 단 `stopped_at`이 있으면 안 만든다(그만두기 = 이번 주까지). "3승 1패"·월 순위는 같은 조합의 행을 모아 계산.
- **챌린지 단위 초대**: 그룹 초대 링크에 `?c=<challenge_id>`를 붙인다(저장 안 함). 가입 후 그 챌린지 참여 화면으로 보냄. 그룹 초대 = 챌린지 초대로 통일.
- **초대 띠 '괜찮아요'**: `suggestion_dismissals`에 `invite:<challenge_id>` + 그 주로 저장 → 그 주만 숨김.

**틈 묶음**
- 묶음 이름(출퇴근·점심 후·저녁·주말)은 그 주 틈 구간에서 **규칙으로 계산**하고 저장하지 않는다. `challenges.when_hint`는 그 코드 목록에서 고른다(9번 "지금 출퇴근 틈" 매칭용).
- 월 목표 숫자의 단위 글자("10곳")는 칸 없이 `sentence`에 둔다. `unit`은 minutes·count·null 그대로.

**알림**
- 크론(1시간): `send_at <= now() AND (expires_at IS NULL OR expires_at > now())`인 pending을 `FOR UPDATE SKIP LOCKED`로 집어 `sending`으로 바꾸고 보낸다. 늦게 돌아도 밀린 것을 따라잡는다.
- 타이머 알림은 켠 뒤 2시간·4시간에 **최대 2번**. 보내기 직전에 `ended_at IS NULL`을 다시 확인한다.
- 보내다 실패하면 `attempts`+1, `last_error`에 이유. 크론은 돌 때마다 `cron_runs`에 `last_run_at`·`last_ok`를 남긴다("보낼 게 없음"과 "크론이 죽음" 구분).
- Expo Push 응답이 `DeviceNotRegistered`면 그 토큰 구독 삭제.

**어드민**
- 관리자는 `users.role='admin'`. 관리자 API는 전부 role 검사 + `admin_actions`에 기록(바꾸기 전·후).
- 관리자 화면(MVP 최소): 사용자 목록, 문의 답변, 알림 큐 상태(실패 다시 보내기), 로그인 기록. `admin_actions`를 보는 화면은 없음(DB 직접 조회, 일부러 비움).
- 로그인 막기: `users.disabled_at`. 인증 가드가 요청마다 확인. 탈퇴(`deleted_at`)와 섞지 않는다.
- 마지막 접속: 인증 가드가 `last_seen_at`이 오늘(KST) 전이면 그때만 갱신(하루 1번 쓰기).
- 관리자도 남의 기록 시각·내용은 기본으로 안 본다(합계만). 문의 처리에 필요할 때만, 그 열람도 `admin_actions`에 남긴다.
- `login_events`는 90일, 보낸 알림·지운 기록은 30일 뒤 정리(0.5GB 아끼기).

**탈퇴**
- 접속 차단(`token_version` +1) → 푸시 구독 삭제, 대기 알림 취소 → 이름·이메일 삭제, 닉네임은 "나간 사람" → 확정된 집계 숫자만 남김. 그룹 주인이면 가장 오래된 멤버에게 넘기고, 없으면 그룹 닫기.

## v1에서 바뀐 것 (논쟁 기록)

| 바뀐 것 | 누가 짚었나 | 왜 |
|---|---|---|
| `member_periods` 추가 (주·달마다 목표) | Codex·4관점 전부 | 목표가 한 칸이면 바꾸는 순간 지난주 회고·팀 점수가 소급해서 바뀐다 |
| 확정 숫자 저장 (`achieved_rate`, `gap_minutes`, `streak`, `best_streak`) | 판정·실용·기획QA | 시간표·기록을 고쳐도 지난 숫자와 최고 기록이 줄지 않게 |
| `timers` 삭제 → `records.ended_at IS NULL` | Claude(반박) → 판정·운영 동의 | 테이블 하나 줄고, 끄면 그대로 기록이 됨. 경합은 조건부 UPDATE로 |
| 자정 넘는 기록 2행 분할 폐기 → 1행 + 집계 때 자르기 | Codex 지적 → Claude 대안 → 판정·실용 동의 | 2행은 수정·삭제가 꼬이고 "1회 20분 이상" 판정이 깨짐 |
| 기록 PK 서버 생성 + `client_event_id` | Codex | 기기 ID 충돌·위조에 안전 |
| `records.user_id` + 복합 FK | 판정·운영·기획QA | 타이머 하나 제약을 걸 수 있게, 주인 불일치 방지 |
| `records.qty`, 0분 기록 허용 | 기획QA | 습관(아침밥)·개수(코테 2문제)를 담기 위해 |
| 월 목표 연결을 챌린지 → `member_periods`로 | 기획QA | 그룹 챌린지·이어하기에서 남의 목표에 섞이던 문제 |
| 목표 조정 이력은 별도 테이블 대신 칸 3개 | 실용·판정 (Codex는 테이블) | 이력을 읽는 화면이 없다 |
| 쉬어가기는 `user_weeks.is_rest` 한 곳 | 판정·기획QA | 두 군데 두면 어느 쪽이 맞는지 모름 |
| 카테고리 가입 때 사람별 복사 | Codex | 기획노트에 원래 이렇게 적혀 있었음 |
| `scope`는 solo·group만, 바꾸기 없음 | Codex·실용 | 바꾸면 비공개 기록이 공개됨 / battle은 그룹끼리 |
| `battles.mode` + 지정 챌린지 | 판정·기획QA → 도연 결정 | 그룹에 챌린지가 여러 개일 때 기준이 없었음 |
| 시간표 버전(고치면 새 행) | 기획QA | "다음 주부터 반영"이 안 되던 문제 |
| `shift_codes` 날짜 넘김 칸 | 기획QA | 밤 근무 → 다음 날 수면 |
| `notification_prefs`, `suggestion_dismissals` 추가 | 판정·기획QA | 알림 끄기·시각, 앱 제안 거절을 저장할 곳이 없었음 |
| 알림 큐 상태·만료·중복 방지 | Codex·운영 | 크론 지연·재시도 때 두 번 가거나 늦게 가는 것 |
| `user_types` → `users.types` 배열 | 실용 | 온보딩 칩에만 쓰임 |
| `weeks` → `user_weeks`, 예외·근무표는 (사람, 날짜)로 | 판정·실용 | 이름 혼동 방지, FK 단순화 |
| `battles.invite_code`, 그룹 나가기 트랜잭션, 그룹 챌린지 참여 검사 | Claude 재검토 | 관계를 화면과 대조하다 발견 |
| 어드민 3테이블 + `users.role` | 도연 | 기획에 어드민이 통째로 빠져 있었음 |
| 이름 정리: `min_session_minutes`, 사용자 행동 `_at` / 크론 확정 `finalized_at` | Claude | 분 단위·"끝" 표시 이름이 섞여 있었음 |
| v2.1: 칸 9개(`inquiries.kind`·`app_version`·`user_agent`, `login_events.reason`, `users.disabled_at`·`last_seen_at`·`custom_type`, `notifications.last_error`, `battles.stopped_at`) + `cron_runs` | 화면↔ERD 대조 → 도연 승인 | 관리자·문의·설정 화면에 있는데 담을 칸이 없었음 |
| v2.1: 대결 매주 이어짐, 초대 중 null 허용 | 화면↔ERD 대조 → 도연 승인 | 14번 "3승 1패"를 만들 다음 주 행의 주인이 없었음 |
| v2.1: `when_hint` 자유 글 → 틈 묶음 코드 | 화면↔ERD 대조 → 도연 승인 | 9번 "지금 출퇴근 틈"과 맞출 수 없었음 |
| v2.2: `push_subscriptions` endpoint·keys → `token`·`platform`, `installed` 삭제 | Expo 전환 → 도연 승인 | 웹 푸시(PWA)가 아니라 Expo Push. "홈 화면에 추가" 여부는 앱에서 의미 없음 |
| v2.2: `users.nickname`·`hide_from_ranking`, `user_weeks.filled_minutes` | 개인 순위 추가 → 도연 승인 | 순위 = 확정 숫자 정렬. 테이블 추가 없이 채움률(filled ÷ gap) |
| v2.2: `user_weeks.gap_minutes`를 주 행 만들 때부터 저장 | API 안티 리뷰(Claude·Codex) | 주중 순위의 분모가 없었음. 틈은 시간표·예외로만 정해져 미리 계산 가능 |
| v2.2: `users.token_version` | API 안티 리뷰 → 도연 승인 | 30일 토큰을 끊을 수단이 없었음(폰 분실). 가드가 이미 users를 읽어서 비용 없음 |
| v2.2: `cheers.to_user` + `to_member` null 허용 | 도연 결정(순위 화면에서도 응원) | 친구 범위에는 같은 챌린지가 없을 수 있어 사람에게 보내는 응원이 필요 |
| 일부러 비움: 카테고리 순서 바꾸기(`sort`=만든 순서), 알림 요일 바꾸기(`weekday` 고정값) | 도연 승인 | MVP 화면 없음, 칸은 나중을 위해 유지 |
