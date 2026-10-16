# 틈 ERD (2026-10-16 초안)

> Postgres. 스토리보드 24화면 + 정책 10개 기준. 시각은 전부 `timestamptz`(UTC 저장, 화면은 Asia/Seoul).
> 원칙: 지우지 않고 숨긴다(카테고리·그룹 탈퇴). 기록은 "누가·무엇을·언제부터·언제까지" 한 줄.

```mermaid
erDiagram
  users ||--o{ user_types : "유형 여러 개"
  users ||--o{ timetables : "시간표 여러 개"
  timetables ||--o{ timetable_blocks : "요일×시간 블록"
  users ||--o{ shift_codes : "교대 코드(D/E/N)"
  users ||--o{ weeks : "주마다 1행"
  weeks ||--o{ week_exceptions : "이번 주만 다른 일정"
  weeks ||--o{ week_shifts : "이번 주 근무표"
  users ||--o{ categories : "소분류(내가 만든)"
  categories ||--o{ categories : "대분류 › 소분류"
  users ||--o{ challenges : "만든 챌린지"
  categories o|--o{ challenges : "카테고리 선택"
  groups o|--o{ challenges : "그룹 챌린지"
  monthly_goals o|--o{ challenges : "월 목표에 연결"
  challenges ||--o{ challenge_members : "참여자 + 각자 목표"
  users ||--o{ challenge_members : ""
  challenge_members ||--o{ records : "기록"
  users ||--o| timers : "한 사람당 하나"
  users ||--o{ monthly_goals : ""
  users ||--o{ group_members : ""
  groups ||--o{ group_members : ""
  groups ||--o{ battles : "우리 팀"
  groups ||--o{ battles : "상대 팀"
  users ||--o{ cheers : "보낸 응원"
  challenge_members ||--o{ cheers : "받은 응원"
  users ||--o{ push_subscriptions : "기기별"
  users ||--o{ notifications : "알림 큐"

  users {
    uuid id PK
    text google_sub UK "구글 로그인 ID"
    text email
    text name
    boolean meals_as_gap "식사를 틈으로"
    timestamptz created_at
    timestamptz deleted_at "탈퇴"
  }
  user_types {
    uuid user_id FK
    text type "worker|student|shift|parent|freelancer|custom"
  }
  timetables {
    uuid id PK
    uuid user_id FK
    text name "평일 출근, 재택 주"
    boolean is_default
  }
  timetable_blocks {
    uuid id PK
    uuid timetable_id FK
    smallint weekday "0=월 … 6=일"
    time start_at
    time end_at "자정 넘으면 다음 날로 2개"
    text kind "sleep|meal|fixed"
    text label "근무, 교회"
  }
  shift_codes {
    uuid id PK
    uuid user_id FK
    text code "D|E|N|OFF|직접"
    time work_start
    time work_end
    time sleep_start "근무 후 수면"
    time sleep_end
  }
  weeks {
    uuid id PK
    uuid user_id FK
    date week_start UK "월요일 (user_id+week_start)"
    uuid timetable_id FK "이번 주 쓸 시간표"
    boolean is_rest "쉬어가기"
    boolean adjust_dismissed "조정 제안 '그대로'"
    timestamptz reviewed_at "회고 끝낸 시각"
    int gap_minutes_cache "계산된 틈(캐시)"
  }
  week_exceptions {
    uuid id PK
    uuid week_id FK
    date on_date
    time start_at
    time end_at
    text label "야근, 여행"
    boolean removes "true=빼기(틈 늘어남)"
  }
  week_shifts {
    uuid week_id FK
    date on_date
    uuid shift_code_id FK
  }
  categories {
    uuid id PK
    uuid user_id FK "null=기본 제공"
    uuid parent_id FK "null=대분류"
    text name
    boolean hidden
    smallint sort
  }
  challenges {
    uuid id PK
    uuid owner_id FK
    text name
    uuid category_id FK
    text measure "time|count|count_min"
    int min_minutes "count_min일 때 1회 최소"
    text period "week|month"
    boolean repeats "이어하기"
    text scope "solo|group|battle"
    uuid group_id FK
    boolean is_habit "틈 0분"
    text when_hint "언제: 출퇴근"
    uuid monthly_goal_id FK
    date starts_on "주 월요일 또는 달 1일"
    date ends_on "repeats면 null"
    timestamptz archived_at
  }
  challenge_members {
    uuid id PK
    uuid challenge_id FK
    uuid user_id FK
    int target "목표(분 또는 회)"
    int carried_over "지난주에서 넘어온 양"
    timestamptz joined_at
    timestamptz left_at
  }
  records {
    uuid id PK "기기가 만든 UUID (중복 방지)"
    uuid member_id FK
    timestamptz started_at
    timestamptz ended_at
    text source "tap|plus|timer|edit"
    uuid split_of "자정·주 나눈 원본"
    timestamptz synced_at
    timestamptz deleted_at
  }
  timers {
    uuid user_id PK "한 사람당 하나"
    uuid member_id FK
    timestamptz started_at "서버 시각"
    smallint nagged "2시간 알림 횟수"
  }
  monthly_goals {
    uuid id PK
    uuid user_id FK
    date month "1일"
    text sentence
    int target "선택"
    text unit "minutes|count|null"
    uuid category_id FK
    boolean done
  }
  groups {
    uuid id PK
    uuid owner_id FK
    text name
    text invite_code UK
    timestamptz closed_at "마지막 사람 나감"
  }
  group_members {
    uuid group_id FK
    uuid user_id FK
    timestamptz joined_at
    timestamptz left_at
  }
  battles {
    uuid id PK
    uuid group_a FK
    uuid group_b FK
    date week_start
    text status "invited|accepted|done"
    numeric score_a "주 끝에 확정"
    numeric score_b
  }
  cheers {
    uuid id PK
    uuid from_user FK
    uuid to_member FK
    text emoji "👏🔥💪❤️"
    date on_date "같은 이모지 하루 한 번 (UK: from,to,emoji,date)"
  }
  push_subscriptions {
    uuid id PK
    uuid user_id FK
    text endpoint UK
    text keys_json
    boolean installed "홈 화면 추가됨"
    timestamptz denied_at
  }
  notifications {
    uuid id PK
    uuid user_id FK
    text kind "sunday_review|monday_gap|timer_nag|shift_ask"
    timestamptz send_at
    timestamptz sent_at "null=아직"
    uuid cancel_key "타이머 끄면 취소"
  }
```

## 왜 이렇게

| 결정 | 이유 | 정책·화면 |
|---|---|---|
| `records.id`를 **기기가 만든다** | 오프라인에서 만든 기록을 올릴 때 같은 ID면 한 번만 저장 → 중복 방지 | 23번, 정책 "기록" |
| `timers`의 PK가 `user_id` | 한 사람당 타이머 하나를 DB 제약으로 | 24번, 핵심 난제 |
| 기록은 `challenge_members`에 붙는다 (challenge가 아니라) | 그룹 챌린지는 같은 챌린지에 사람마다 목표가 다르다. 기록도 사람별 | 13번 "목표는 각자" |
| `weeks` 테이블이 있다 | 쉬어가기·조정 제안 거절·회고 완료·이번 주 시간표가 전부 "그 주"의 상태 | 6·11·15번 |
| `week_exceptions.removes` | 야근(더하기)과 리더모임 빠짐(빼기)을 한 테이블로 | 7번 |
| 틈은 저장하지 않고 **계산** (`gap_minutes_cache`만) | 시간표·예외·근무표가 바뀌면 다시 계산. 캐시는 월요일 알림 문구용 | 틈 계산 엔진 |
| 자정·주 넘는 기록은 **나눠서 2행** + `split_of` | 주간 합계 쿼리가 단순해진다. 원본 관계는 남긴다 | 정책 "기록", 24번 |
| `categories.user_id = null`이 기본 11개 | 기본 목록을 코드에 박지 않는다. 숨기기만 가능 | 18번 |
| `challenges.scope`와 `group_id` | 혼자 만든 걸 나중에 그룹으로 바꿀 수 있다 (`scope` 변경 + `group_id` 채움) | 13번 |
| `battles`는 주 단위 1행, 월 순위는 집계 | 시즌 순위 테이블을 따로 두지 않는다. 승패는 `score_a/b`에서 | 14번 |
| `cheers`에 (from, to, emoji, date) UK | "같은 이모지 하루 한 번"을 제약으로 | 정책 "공개 범위" |
| `notifications`가 큐 | 보낼 시각을 미리 쌓고, 크론이 `send_at <= now AND sent_at IS NULL`만 보낸다. `cancel_key`로 타이머 알림 취소 | 핵심 난제 "알림" |
| 탈퇴는 `deleted_at` | 그룹 기록에 "나간 사람"으로 남아야 평균 이력이 안 깨진다. 개인정보(email·name)는 탈퇴 시 비운다 | 18번 |

## 안 넣은 것 (일부러)

- 개인 순위·일일 미션·댓글 테이블 — 정체성에서 탈락
- 체중 같은 결과 숫자 — 담지 않기로
- 시즌 보상·지역 리그·참가비 — 확장 때

## 다음

- API 목록(#6)에서 각 화면이 어느 테이블을 읽고 쓰는지 짝 맞춤(#7)
- 마이그레이션 도구는 3단계 뼈대 때 (Prisma 또는 TypeORM, 설계와 무관)
