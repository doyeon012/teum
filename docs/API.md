# 틈 API 목록

> 기준: `docs/ERD.md` · 기획노트 4장(정책, MVP 표) · 스토리보드 30화면. "순서"는 기획노트 만드는 순서 ①~⑥. 지금 규칙만 적는다 — 개수 변천·이전 초안과의 차이는 git 기록.

---

## 1. 원칙

### 1-1. 인증 — Bearer JWT

- `Authorization: Bearer <JWT>`. 앱은 `expo-secure-store`, 웹 빌드는 localStorage(XSS는 CSP·외부 스크립트 최소화로 감수). 수명 30일, 리프레시 토큰 없음(MVP).
- **자동 연장:** 만료가 7일 안으로 남은 토큰이 오면 응답 헤더 `X-New-Token`에 새 토큰(30일)을 실어 보낸다. **단 구글로 로그인한 날부터 90일까지만** — JWT에 처음 로그인 시각(`auth_time`)을 넣고, 90일이 지나면 연장하지 않는다(새 토큰 만료도 90일을 넘지 않게). 석 달에 한 번 구글 버튼 탭. 훔친 토큰이 연장으로 영원히 살지 않게(10-19 도연 결정, 리프레시 회전 대신).
- **끊기:** JWT에 `users.token_version`을 넣고 가드가 비교한다(어차피 요청마다 users 행을 읽으므로 추가 비용 없음). "모든 기기에서 로그아웃"(`POST /me/logout-all`)이 +1 하면 기존 토큰이 전부 무효.
- 앱·웹은 요청마다 `X-Client: ios|android|web/<버전>`을 보낸다(로그인 기록·문의의 기기 표시. UA 파싱 대신).
- 구글 ID 토큰의 `aud`는 iOS·안드로이드·웹 클라이언트 ID 3개 중 하나면 통과(`GOOGLE_CLIENT_IDS`, 쉼표 구분).
- 로그인: **`POST /v1/auth/google`** body `{ idToken }`(웹 빌드는 구글 JS 로그인, 앱은 ③ 앱 빌드에서 네이티브 구글 로그인 — Expo Go 에선 구글이 `exp://` 돌아올 주소를 안 받아 **앱 연결 코드**로 들어간다, 10-26) → 서버가 구글 공개키로 검증 → 처음이면 가입(닉네임은 자동 `틈러` + 숫자 4자리, 겹치면 다시 뽑음. 기본 대분류 11개 복사(10-25)) → `{ token, next: 'TYPE' | 'HOME' }`. 시간표가 없는지는 앱이 `GET /v1/timetables`로 판단한다(10-21 — auth·users 는 timetables 아래라 못 읽음). 막힌 계정은 403 `LOGIN_BLOCKED`. 성공·실패 모두 `login_events`(실패면 `reason`).
- 로그아웃: 서버 API 없음. 앱이 토큰을 지운다. 앱은 먼저 이 기기 구독을 지운다(`DELETE /push-subscriptions?token=`, #28).
- CORS: `WEB_ORIGIN`(웹 빌드 주소)만 허용. 앱은 출처가 없어 대상이 아니다. 쿠키를 안 쓰니 CSRF·`state` 비교는 해당 없음.
- **요청마다 users 행 1개 읽기**: 가드가 `users`(PK)를 읽어 `token_version`·`deleted_at`(탈퇴)·`disabled_at`(로그인 막기)·`role`을 함께 본다 → 탈퇴·로그인 막기가 **바로** 반영된다. 앱은 401 또는 403 `LOGIN_BLOCKED`를 받으면 어느 화면에서든 토큰을 지우고 1번으로(막힌 문구는 1번에 보여 줌, 10-25). 같은 자리에서 `last_seen_at`이 오늘(KST) 전이면 갱신(하루 1번 쓰기).

### 1-2. 버전

경로 앞 `/v1`(NestJS URI 버저닝). 깨지는 변경만 `/v2`. 폰에 며칠 남은 오프라인 큐가 옛 형식으로 올라올 수 있어 `/v1/records/sync`는 끝까지 하위 호환.

### 1-3. 에러 형식

```json
{ "error": { "code": "TIMER_RUNNING", "message": "이미 켜진 타이머 있음", "details": { "timer": { } } } }
```

- 화면은 `code`로 분기한다(고정 영문 대문자). 주요 code: `UNAUTHENTICATED`(401) · `LOGIN_BLOCKED`(403) · `NOT_FOUND`(404, **볼 수 없는 남의 것은 404** — 있다는 것도 안 알림) · `FORBIDDEN`(403, **화면에 보이는데 권한만 없는 것** — 예: 팀원이 대결 그만두기, 멤버가 초대 링크 다시 만들기) · `NICKNAME_TAKEN`(409) · `VALIDATION`(400) · `TIMER_RUNNING`(409) · `TIMER_TOO_LONG`(422, 24시간 초과) · `FUTURE_TIME`(422, 서버보다 2분 넘게 미래) · `GROUP_FULL`(409) · `GROUP_TOO_SMALL`(409) · `BATTLE_ACTIVE`(409, 살아 있는 대결이 있는 그룹 — 11-04 #42) · `NO_GROUP_CHALLENGE`(409, 평균 대결인데 그 그룹에 끝내지 않은 주 그룹 챌린지가 없음 — 점수를 낼 게 없어 매주 비김, 11-17 #165) · `NOTIFICATION_EXPIRED`(409) · `PERIOD_FINALIZED`(409, 확정된 기간의 목표·쉬어가기 바꾸기) · `RECORD_CONFLICT`(409, 기록 고칠 때 `baseRev` 가 서버 rev 와 다름 — `details.record` 에 서버본, 10-26) · `PUSH_TOKEN_TAKEN`(409, 아직 쓰는 다른 계정의 기기 토큰 — (11-06 #124 후속)) · `NO_TIMETABLE`(409, 시간표 없이 주를 열 때 — 3번으로, 10-23) · `CATEGORY_TAKEN`(409, 같은 대분류 안 같은 이름) · `ADMIN_SELF`(409, 관리자가 자기 계정을 막거나 role 내리기 — 스스로 잠김 방지) · `DEFAULT_TIMETABLE`(409, 다른 시간표가 있을 때 기본 지우기) · `CHALLENGE_STARTED`(409, 기록이 있거나 확정된 기간이 있는 챌린지의 재는 법 바꾸기 — 11-10 #165) · `PLAN_OVERLAP`(409, 같은 요일 내 다른 계획과 겹침 — 12-04 #207) · `RATE_LIMITED`(429, 전역 IP당 1분 60회 · 로그인·앱 연결 10회 · 그룹/대결 초대 미리보기·수락 30회 · 문의·테스트 알림 5회) · `INTERNAL`(500, 문구 숨기고 로그만) · `DB_UNAVAILABLE`(503, `/health?db=1`만)(10-25). 코드는 `common/errors.ts` 표와 같이 간다. 확정 뒤 올라온 **기록**은 에러 없이 받는다(1-6).
- 저장은 하고 알려만 줄 것은 에러가 아니라 성공 응답의 `warnings: [{ "code": "OVERLAP", "recordIds": [] }]`. (겹침, 틈보다 큰 목표 `OVER_GAP`, 마감 지난 주 `LATE_FOR_FINALIZED`)

### 1-4. 멱등 (`client_event_id`)

- 기록 만들기·타이머 시작·sync 항목마다 기기가 UUID를 붙인다. DB `UNIQUE (user_id, client_event_id)`.
- 같은 id가 다시 오면 처음 만든 행을 돌려준다. `POST /records`·`POST /timer` 는 처음이든 다시든 **201** 이고, 다시면 `duplicate: true`(11-02 코드 기준). sync에서는 항목 결과 `duplicate`.
- 타이머 끄기는 id가 아니라 **조건부 UPDATE**로 멱등(이미 꺼졌으면 200 + 그 행).
- 수정 충돌은 `records.rev`: **rev는 서버만 올린다.** 기기는 고칠 때 자기가 마지막으로 본 rev를 `baseRev`로 보내고, 서버는 `baseRev = stored.rev`일 때만 반영하고 rev+1. 다르면(그사이 다른 기기가 고침) `conflict` + 서버 최신본 — 폰은 서버본으로 바꾸고 "다른 기기에서 고친 내용으로 바뀌었어요" 토스트. (10-19 수정: 전엔 기기가 rev를 올려 "큰 값이 이김"이었는데, 오프라인에서 여러 번 고친 기기가 최신 수정을 이기는 문제)
- 그 밖의 자연 키: 응원 `UNIQUE (from_user, to_member, emoji, on_date)` → 두 번째는 200, 푸시 구독은 `token` upsert(다른 사람 것으로 저장돼 있으면 지금 사람으로 옮김), 초대 수락은 이미 멤버면 200.

### 1-5. 시간대 (KST)

- 저장 UTC `timestamptz`, 주고받는 시각은 ISO 8601 + 오프셋(`2026-10-22T07:42:00+09:00`).
- 주 = 월 00:00 ~ 일 24:00 `Asia/Seoul`. 경로 `{week}` = 그 주 월요일 날짜(`2026-10-19`) 또는 `current`. 월요일이 아니면 400. **범위는 지난 52주 ~ 다음 주**, 밖이면 400(GET이 `user_weeks`를 get-or-create 하므로 아무 주나 행을 만들지 않게). `{month}` = `2026-10`.
- 주·날짜 계산은 서버 `common/kst.ts`(`kstWeekStart`)에서만. 앱은 계산하지 않고 서버 값을 쓴다(미리보기도 API, 코드설계 2-3).
- JSON 객체 응답에 `server_now`(인터셉터가 붙임) — 타이머 경과·"방금 끝"은 서버 시각 기준. 배열 응답(`GET /admin/crons`)과 204 에는 없다(11-02).

### 1-6. 권한

- 기본: 로그인 필요 + **내 것만**. 남의 id를 넣으면 404.
- **`member_id`는 받지 않는다.** 기록·목표 API는 `challenge_id`만 받고 서버가 (`challenge_id`, 로그인한 사람)으로 `challenge_members`를 찾는다. DB 복합 FK `records (member_id, user_id) → challenge_members (id, user_id)`가 한 번 더 막는다.
- 그룹: 그룹 멤버(`group_members.left_at IS NULL`)만 읽는다. 응답은 **합계 쿼리 하나**에서만 — 기록 시각·다른 챌린지·시간표는 절대 안 나간다.
- 관리자: `/v1/admin/*` 전부 `users.role='admin'` 가드. 아니면 **404**(스토리보드 26 상태). 바꾸는 API는 **같은 트랜잭션에서 `admin_actions`에 기록**(`detail` = 바꾸기 전·후, 이유).
- 크론: `/v1/internal/*`는 Bearer 대신 `X-Cron-Secret`(env `CRON_SECRET`, 상수 시간 비교, 틀리면 404). Render로 직접 부른다. 공개 = 로그인 없이.
- 확정 뒤에 올라온 기록: 거절하지 않는다. 저장되고 개인 통계(`/records`, 타임라인)에만 들어간다. 확정 숫자(`finalized_at` 있는 행)는 안 바뀐다. 응답 `warnings: LATE_FOR_FINALIZED` → 폰 "이미 확정된 기간이라 점수에는 안 들어가요". (10-26) 경고는 `finalized_at` 이 아니라 **마감 시각**으로 판단 — 크론이 늦거나 실패해도 "안 셈"과 경고가 어긋나지 않게. 마감 지난 기간에 목표 행이 없으면 목표 0 행을 만든다(0% 로 확정되지 않게).
- **마감은 크론 실행 시각이 아니라 정해진 시각:** 확정은 `coalesce(records.changed_at, created_at) <= 마감(월 12:00 KST)`인 기록만 센다 — 마감 뒤에 끈 타이머·고친 기록도 그 주 확정에서 빠진다(11-05 #124, 응답의 `LATE_FOR_FINALIZED` 와 같은 뜻). 14:00 예비 실행이나 며칠 뒤 따라잡기여도 결과가 같다.

### 1-7. 페이지네이션

- 사용자 화면 목록은 작아서(한 주 기록, 내 그룹 등) **기간으로 자르고** 페이지를 두지 않는다.
- 쌓이는 목록(관리자 3개 — 사용자·문의·로그인 기록, 내 문의)만 **커서 방식**: `?limit=50&cursor=<불투명 문자열>` → `{ "items": [], "nextCursor": "..." | null }`(응답 칸은 다른 API 처럼 camelCase, 10-25). 정렬은 `(created_at DESC, id DESC)`, 커서는 마지막 줄의 둘을 base64url 로(`common/cursor.ts`). OFFSET은 안 쓴다.

---

## 2. 모듈별 엔드포인트

표기: 테이블 칸 `R` 읽기 / `W` 쓰기. `get-or-create` = `INSERT … ON CONFLICT DO NOTHING` 후 읽기(ERD 규칙).

### system · auth (4)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| GET | /v1/health | 서버 깨우기·상태 | 1, 9 | — | ① | 공개. 앱 열 때 먼저 던지고 기다리지 않음(Render 깨우기) |
| POST | /v1/auth/google | 구글 ID 토큰 검증 → JWT 발급. 처음이면 가입(닉네임 자동 + 기본 대분류 11개 복사, 한 트랜잭션 — 10-25). 응답 `next`로 2번(유형)·9번(홈) 중 어디로 갈지(3번은 앱이 판단) | 1 | R users / W users, categories, login_events | ① | 공개. 200. 구글 토큰 불량은 401 `UNAUTHENTICATED`(기록 `google_token`, user_id null), 막힘·탈퇴는 403 `LOGIN_BLOCKED`(기록 `disabled`·`deleted`)(10-25) |
| POST | /v1/auth/link-code | 앱 연결 코드 만들기(웹 설정 18번 '앱에 연결') → `{ code(8자리, I·O·0·1 없음), expiresAt(5분) }`. 한 사람당 하나 — 새로 만들면 앞 코드 무효. 지금 `token_version` 에 묶임 | 18 | 없음(서버 메모리) | ① | 로그인 필요. 201. 서버 1대·5분이라 메모리(잠들면 사라짐 → 다시 받기) (10-26, #81) |
| POST | /v1/auth/link | `{ code }`(대소문자·공백·하이픈 무시) → `/auth/google` 과 같은 `{ token, next }`. 한 번만. (11-06 #124 후속) 새 토큰의 구글 로그인 시각(`auth_time`)은 코드를 만든 웹 토큰 것을 이어받음 — 코드를 거듭 만들어 90일 상한을 늘리지 못함. 웹 세션이 상한에 닿았으면 401 | 1 | R users / W login_events | ① | 공개. **1분 10회**. 틀림·지남·그사이 모든 기기 로그아웃은 401 `UNAUTHENTICATED`(기록 `link_code`, user_id null), 막힘·탈퇴는 403 `LOGIN_BLOCKED`. Expo Go 용 — ③ 앱 빌드 뒤 지울지 'PC↔폰 연결'로 남길지 정함 (10-26) |

### me (4)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| GET | /v1/me | id·이름·이메일·**닉네임·순위에 나오기**·유형(`types`, null = 아직 안 고름)·`customType`·`mealsAsGap`·role. 알림 설정은 `GET /notification-prefs`(#28). 카테고리 수는 응답에 없음(MeDto — 설정은 `GET /categories` 로) | 2, 5, 18, 22 | R users | ① | 알림 설정은 /me 에 없음(users 가 notifications 보다 아래). 기기 허용 상태는 기기 값(expo-notifications) |
| GET | /v1/me/stats | (11-10 #155) 설정 프로필 카드 '나의 한 달': `{ month, monthFilledMinutes(이번 달 채운 시간 — 이번 주까지 · 주마다 틈까지), monthRate(채운 ÷ 틈 합, 틈 없으면 null), streakWeeks, recent[6]{ weekStart, rate(쉰 주 · 행 없으면 null) } }`. 주 채운 시간은 순위와 같은 규칙(확정 filled_minutes · 전엔 기록 겹침 합침) | 18 | R user_weeks, records | ⑤ | review 모듈(집계) `review/stats.service.ts`. 경로만 me 밑 |
| PATCH | /v1/me | 유형(여러 개, `custom`이면 `customType` 이름), 식사를 틈으로 칠지(`mealsAsGap`), **닉네임, 순위에 나오기(`hideFromRanking`)** | 2, 3, 18 | W users | ① | `mealsAsGap` 바꾸면 틈은 다음 계산부터. 닉네임 겹치면 409 `NICKNAME_TAKEN`, 2~12자 |
| DELETE | /v1/me | 탈퇴: 한 트랜잭션 — 막기 → 푸시 구독 삭제·대기 알림 취소 → 그룹 주인 넘김/닫기 → 이름·이메일 null, 닉네임은 `나간 사람 <id>`로(unique 라 id 전체를 붙임, 화면엔 '나간 사람'만), `deleted_at`, `token_version` +1. (10-24) ①에서는 users 만 — 푸시·그룹 정리는 그 테이블이 생길 때 같은 트랜잭션에 더함. (#41, 11-02) 그룹 정리 들어감. **(#90 A안, 11-03) 개인 내용 지우기** — 기록·시간표 블록·카테고리·이번 주만 다른 일정 삭제, 시간표 이름·혼자 챌린지 이름 가림(행은 확정 숫자가 가리켜 남김), 문의는 행 남기고 본문만 '(탈퇴)'. 남는 것: 이름 없는 users 행 · user_weeks·member_periods 확정 숫자 · (넘겨진) 그룹 챌린지 이름 · login_events(90일 정리). 직접 쓴 유형(custom_type)·문의 기기 정보도 지움, 닫힌 그룹에 남은 내 그룹 챌린지 이름도 가림. (11-04 #90 점검) 고른 유형(`types`)도 null, 교대 근무 코드(`shift_codes`)·근무표 삭제(근무표가 코드를 가리켜 weeks → timetables 순). **확정 크론은 탈퇴한 사람을 건너뜀** — 기록을 지웠으니 마감 전 기간을 0 으로 굳히지 않게(그 기간은 숫자 없이 남음, 리뷰 11-03). 진입점은 맨 위 admin 모듈 `AccountController`(지울 테이블 주인이 records·admin 까지라) — 모듈마다 `purgeForWithdraw`/`anonymizeForWithdraw` 를 한 트랜잭션에서. ③ 푸시 정리도 여기에 한 줄 더. 같은 구글 계정 재로그인은 403 `LOGIN_BLOCKED` | 18 | W users, push_subscriptions, notifications, groups, group_members, challenge_members | ① | 204. 확정 숫자(`member_periods`·`user_weeks`)는 남김. 개인 기록 삭제는 `records.deleted_at` 후 30일 정리. 순위에서는 빠짐 |
| POST | /v1/me/logout-all | 모든 기기에서 로그아웃: `token_version` +1, 내 푸시 구독 전부 삭제(11-04 #124 — 진입점은 admin `AccountController`, users 가 notifications 보다 아래라). 이 기기 로그아웃은 서버 호출 없이 앱이 토큰을 지움(Bearer, 10-24) | 18 | W users, push_subscriptions | ① | 204. 폰을 잃어버렸을 때. 이 기기도 다시 로그인 |

### schedule — 시간표·교대 코드 (5)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| GET | /v1/timetables | 보관 안 된 시간표 + 블록 + 교대 코드 | 3, 7, 18 | R timetables, timetable_blocks, shift_codes | ① | 작아서 상세 GET 없음. (11-04 #31) 응답 `{ timetables, shiftCodes[{ id, code, workStartMin, workEndMin, sleepStartMin, sleepEndMin, sleepDayOffset }] }` — 보관 안 된 코드, 순서대로 |
| POST | /v1/timetables | 시간표 만들기(이름 — 없으면 '평소', 블록 전체. `kind`: sleep·meal·fixed·commute(이동 중 틈 — 앱은 출근 · 퇴근 칸의 '이동 중 틈으로 쓰기'를 켠 칸만 이 값으로, 끄면 fixed, 12-08 #209)·rest(쉬기 = 틈에서 뺌)). 첫 시간표면 기본. 같은 사람의 쓰기는 users 행 잠금으로 한 줄로 | 3, 18 | W timetables, timetable_blocks | ① | (11-03 #32) 여러 개: 첫 것만 기본, 둘째부터 기본 아님. 복사 = 앱이 저장된 시간표의 블록을 그대로 보내 새로 만듦(서버 복사 API 없음). 이번 주 `user_weeks.timetable_id` 채우기는 weeks 모듈(주 행을 만들 때 기본 시간표). 자정 넘는 블록은 1행(`end_min` ≤ 2880). 서버는 범위·`kind`·이름(제어 문자 없이)만 검사, 겹침은 앱이 막고 계산이 합침. 이름·label 1~20자, 블록 최대 200개. 201 |
| PUT | /v1/timetables/{id} | 보낸 칸만 — 이름·`is_default`(true 만, 끄기 없음: 다른 시간표를 기본으로 하면 자동으로 꺼짐)·블록 전체 교체. **블록이 바뀌면 새 행을 만들고 옛 행 `archived_at`·`is_default=false`** → 새 id 반환 | 3, 18 | R timetables / W timetables, timetable_blocks | ① | 이번 주 `user_weeks.timetable_id`는 옛 행 그대로 → "다음 주부터" 반영. 기본 바꾸기도 다음 주부터 |
| DELETE | /v1/timetables/{id} | 지우기(`archived_at`). 기본 시간표는 다른 시간표가 있으면 못 지움(409 `DEFAULT_TIMETABLE` — 먼저 다른 시간표를 기본으로, 스토리보드 3번). 하나뿐이면 지울 수 있음 → 시간표 없음 → 앱이 3번으로(설정 18번 '지우기', 10-24) | 3, 18 | W timetables | ① | 이번 주 `user_weeks.timetable_id`는 그대로 → "다음 주부터" |
| PUT | /v1/shift-codes | 교대 코드 전체 교체(D/E/N/OFF, 근무·수면 시각, `sleep_day_offset`) | 3, 18 | W shift_codes | ④ | 교대근무 유형만. `week_shifts`가 참조 중인 코드는 지우지 않고 남김. (11-04 #31) `{ codes: [{ id?, code(1~4), workStartMin?, workEndMin?(끝 ≤ 시작이면 다음 날), sleepStartMin?, sleepEndMin?(하루 안), sleepDayOffset?(0·1) }] }`(10개까지, 보낸 순서 = 보여 줄 순서) → `{ shiftCodes }`. id 있으면 고치기(근무표가 가리키는 id 그대로), 없으면 새로. 빠진 코드는 지우되 근무표가 가리키면 FK RESTRICT 에 막혀 `archived_at`(지난 주 틈 그대로, 새로는 못 씀) — timetables 가 weeks 표를 안 읽고 DB 가 판단. 근무·잠은 둘 다 또는 없음(OFF), 같은 코드 두 번 400 |

### weeks — 이번 주 틈·예외·쉬어가기·조정 (8, timeline 은 안 만듦)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| POST | /v1/weeks/preview | **틈 미리보기**(저장 안 함): `{ blocks, mealsAsGap }` → 틈 총량·깨어 있는 시간·고정 시간, 요일별 틈, 비는 구간(30분 이상), 묶음(출퇴근·저녁·주말·그 밖). 계산은 `weeks/gap.ts` | 3, 7 | 없음(계산만) | ① | 10-23 확정. 블록 검사는 POST /timetables 와 같음. 7번은 ④에서 그 주 블록(시간표+예외)을 넣어 전·후 비교 |
| GET | /v1/weeks/{week} | **이번 주 묶음**: `weekStart` · `timetableName` · `isRest` · `finalizedAt` · `gap`(미리보기와 같은 모양: 총량·깨어·고정·요일별·구간·묶음). 시간표 없으면 409 `NO_TIMETABLE`. 근무표(11-04 #31 — `shifts`, 아래 PUT shifts)·다음 주 변경 안내는 ④(이번 주만 다른 일정은 6-1 #30) (10-23) | 6, 7, 13, 19 | R user_weeks, timetables, timetable_blocks, week_exceptions, week_shifts, shift_codes, users / W user_weeks(get-or-create, 틈 계산해 `gap_minutes`에 저장) | ① | 틈은 시간표·예외로만 정해지므로 주 행을 만들 때 계산해 `gap_minutes`에 둔다(순위 분모, 시간표를 고쳐도 이번 주는 그대로). 응답의 구간·묶음은 저장 안 하고 그 주 `timetable_id`로 다시 계산. 확정 전에는 예외·근무표를 바꿀 때 다시 계산. 7번 미리보기는 `POST /weeks/preview` (11-02 #30) 응답에 `exceptions`(그 주 이번 주만 다른 일정, 날짜·시각 순)도. 확정 전이면 예외까지 반영해 다시 계산하고, 저장 틈(`user_weeks.gap_minutes`)이 다르면 맞춰 둠 |
| PUT | /v1/weeks/{week}/exceptions | 이번 주만 다른 일정 통째로 바꿈: `{ exceptions: [{ date, startMin, endMin, label, removes }] }`(최대 50, 하루 안 구간) → 200 `WeekDto`(다시 계산) | 7 → 6 | W week_exceptions, user_weeks.gap_minutes(같은 트랜잭션) | 6-1 | (11-02 #30) **이번 주만**(다음 주는 400 — 다음 주 행을 지금 시간표로 굳히지 않게), 그 주 밖·없는 날짜·끝 ≤ 시작·이름 1~20자(다듬은 뒤) 아니면 400, 확정된 주 409 `PERIOD_FINALIZED`, users 행 잠금. 바빠요는 바쁜 시간에 더하고 비어요는 고정 일정(근무·수업)에서만 뺌(잠·식사·쉬기는 그대로). 근무표(week_shifts)·틈 전후는 ④. 조정안은 응답에 안 싣고 `/today` 의 `adjustment` 로(조정안은 기록 진행이 필요해 records 모듈 — weeks 는 아래라 진행을 모름, 11-03 #33) |
| GET | /v1/weeks/{week}/timeline | 요일×시간: 고정(시간표+예외+근무·수면), 빈 틈, 기록 칸(기록 id) | 16 | R user_weeks, timetable_blocks, week_exceptions, week_shifts, shift_codes, records | ④ | 1행 기록을 칸 경계로 잘라 칠함 (11-02) ①에선 안 만듦 — 16번은 `GET /weeks/current` + `GET /records` + `GET /today` 조합으로 그림(#36). 예외·근무표가 들어오는 ④에서 필요하면 이 경로로 |
| PUT | /v1/weeks/{week}/shifts | 이번 주 근무표 통째로 `{ shifts: [{ date, codeId }] }`(없는 날 = 시간표대로) → 그 주 묶음 | 7 → 6 | W week_shifts, user_weeks.gap_minutes | ④ | (11-04 #31) **이번 주만**(400), 그 주 날짜·하루 코드 하나(400), 지금 쓰는 내 코드만(404), 확정된 주 409, users 행 잠금. 틈: 코드의 근무(끝 ≤ 시작이면 자정에서 나눠 다음 날까지)와 근무 뒤 잠(그날 + `sleepDayOffset`)을 바빠요 구간으로 `weeks/gap.ts` 에(`weeks/shifts.ts`). 지난 주 일요일 근무표도 읽음(밤 근무가 월요일로 넘어와서). 시간표 잠과 겹치면 합침. `plainGapMinutes`(조정 기준)는 근무표 포함 — 근무표만으로 '틈이 줄었어요'를 안 물음. `WeekDto.shifts[{ date, codeId, code }]`  (11-06 #124 후속) 일요일 밤 근무·근무 뒤 잠은 다음 주 월요일로 넘어가므로, 다음 주 행이 이미 있으면 그 저장 틈도 같이 다시 계산 |
| PUT | /v1/weeks/{week}/timetable | 이번 주에 쓸 시간표 바꾸기 `{ timetableId }` → 그 주 묶음(다시 계산, 저장 틈도 맞춤) | 6 | W user_weeks.timetable_id(·gap_minutes) | ④ | (11-03 #32) **이번 주만**(400), 내 것이고 보관 안 된 시간표만(404), 확정된 주 409, users 행 잠금. 기본(`is_default`)은 그대로 — 다음 주는 기본으로 새 행. 식사 설정은 그 주 행 스냅샷 그대로. `WeekDto` 에 `timetableId` |
| PUT | /v1/weeks/{week}/rest | 쉬어가기 켜기/끄기 `{ "on": true }` → 그 주 묶음(`GET /weeks/{week}` 과 같은 모양) | 6, 9, 11 | W user_weeks.is_rest | ④ | **이번 주만**(지난 주·다음 주 400 — 지나간 주를 뒤늦게 쉬어 연속을 살리지 못하게), 확정된 주는 409. 다음 주는 새 행이라 자동 복귀. (11-03 #34) 숫자 규칙은 `review/aggregate.ts` 하나: 쉰 주의 주 챌린지는 달성률 null(보류 — 회고 못 채운 양 0, 넘어온 양 없음, 그룹 '—'), 달 챌린지는 그 달 주(목요일 기준) 중 쉰 주만큼 목표를 줄여 계산(`restAdjustedTarget`, 4주 중 1주 → 75%, 정수 반올림) — 확정 크론·회고·`/today`·그룹 진행률이 같은 값. `target` 칸은 그대로 두고 읽을 때 줄임. 연속은 멈춤 |
| POST | /v1/weeks/{week}/adjustment | 목표 조정 `{ "action": "apply", "targets": [{ challengeId, target }] }` 또는 `{ "action": "keep" }` → 204(앱은 `/today` 다시) | 11 | W member_periods(`original_target`·`adjusted_at`·`gap_at_adjust`·`target`), user_weeks.adjust_dismissed | ④ | `original_target`은 처음 조정 때만 채움. 그룹 챌린지도 내 행만, 알림 없음. (11-03 #33) challenges 모듈 소유(member_periods 를 써서, continue 와 같음). **이번 주만**(400), 이번 주 목표가 있는 내 주 챌린지만(아니면 404 — 달 챌린지 포함), 줄이기만(늘리면 400 — 올리기는 정하기 화면), apply 에 targets 없으면 400, 확정된 주 409. 조정안 계산은 `challenges/adjust.ts` 하나(아래 `/today` 의 `adjustment`) |

### categories (3)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| GET | /v1/categories | 대분류(기본 순서) + 소분류(만든 순서). `?includeHidden=true` 면 숨긴 것도. 숨긴 대분류의 소분류는 같이 숨음 | 13, 18 | R categories | ① | 응답 `{ categories: [{ id, name, hidden, children: [] }] }` (10-25) |
| POST | /v1/categories | 소분류 추가 `{ parentId, name }`(1~20자). 201 | 13, 18 | W categories | ① | 없는·남의 대분류는 404, 소분류 밑은 400, 같은 대분류 안 같은 이름 409 `CATEGORY_TAKEN`. 복합 FK가 DB 에서도 막음 |
| PATCH | /v1/categories/{id} | `{ name?, hidden? }` 보낸 칸만 | 18 | W categories | ① | 삭제 없음. 대분류는 숨기기만(이름 바꾸면 400 — 회고 문구가 흔들려서). 순서 바꾸기는 MVP 밖(기획노트) |

### challenges — 만들기·기간 목표·이어하기·참여 (7)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| GET | /v1/challenges?week= | 그 주 내 챌린지 카드: 측정·기간·반복·참여·카테고리·`when_hint`, 기간 목표, 진행, 넘어온 양, 이번 달 챌린지 진행, 틈 사용량(목표 합 / 틈), **이어하기 대기 목록**, 앱 제안 1개, 첫 주면 유형 추천 3개 (월 목표는 `GET /monthly-goals`) | 8, 13 | R challenges, challenge_members, member_periods, records, categories, user_weeks(get-or-create), suggestion_dismissals, monthly_goals, users.types | ① | 응답 `{ weekStart, gapMinutes(시간표 없으면 null), usedMinutes, challenges: [카드 + categoryName·groupName·weekUseMinutes·progress·carried], pending: [{ id, name, period, lastTarget, lastMinSessionMinutes }], firstWeek }`. 틈은 weeks 가 그 주 행을 만들며 계산(6번과 같은 숫자 — '행을 만들지 않음'은 member_periods 얘기). 달 챌린지는 **그 주가 속한 달 = 그 주 목요일이 든 달**의 목표(만들기·목표 고치기·목록이 전부 이 규칙 — `challenges/period.ts monthAnchorOf`, 폰 `monthStartOfWeek`), 주 틈 사용량은 목표 × 7/날수(10-25 결정). `progress` 는 지금도 null(11-02 코드 기준 `challenges.service.ts` — 진행은 9번 `GET /today` 에서 봄). `carried` 는 바로 앞 기간이 '다음 주로'이고 확정됐을 때 못 채운 양, 아니면 null(10-26). 유형 추천 3개는 폰 `user-types.ts` 표(서버는 `firstWeek` 만). 앱 제안·월 목표는 ④. (#38) 카드 = **나가지 않은 내 참여** 기준 — 남이 만든 그룹 챌린지도 참여했으면 보이고 `groupName` 이 붙음. ChallengeDto 에 `scope`·`groupId`·`isOwner`(내가 만든 것 — 아니면 화면이 이름·카테고리·반복·끝내기를 잠그고 내 목표만) (11-10 #165) 카드에 `measureLocked` — 그룹 챌린지이거나 기록·확정된 기간이 있으면 true(재는 법 못 바꿈, PATCH 와 같은 조건) (11-04 #35) `suggestion` = 앱 제안 1개 `{ key, name, measure, isHabit, period, target, categoryId, categoryName }` 또는 null — `challenges/suggestions.ts`: 유형(users.types) 후보 + 공통 후보 중 이미 있는 이름·이번 주 거절 뺀 것에서 그 주 날짜로 하나(새로고침해도 같음). 시간 목표 = 남은 틈(틈 − 쓰기로 한 것)의 10% 30분 단위(30분~5시간, 달은 ×4), 남은 틈 1시간 미만이면 시간 챌린지 안 냄. 첫 주에 카드 0개면 null(폰 유형 추천 3개가 대신). 카테고리는 내 대분류 중 같은 이름(숨겼으면 null) |
| POST | /v1/challenges | 만들기 + 내 참여 + 이번 기간 목표 `{ name(1~30), categoryId?, measure, period, repeats, isHabit?, whenHint?, target, minSessionMinutes?, scope?(기본 solo), groupId? }`. 선택 `monthlyGoalId`(#37 — 그 기간이 속한 달의 내 월 목표, 주는 목요일 기준. 다른 달이면 400, 남의·없는 것 404) | 13 | W challenges, challenge_members, member_periods / R group_members, user_weeks(get-or-create) | ① | 201 `{ challenge, warnings: [{ code }], gapMinutes }`. (#38) `scope=group` 이면 `groupId` 필수·solo 면 보내면 400, 그 그룹의 지금 멤버가 아니면(남의·닫힌·나간 그룹) 404. 카테고리는 만든 사람 것(다른 멤버 카드에도 그 이름). 틈보다 크면 `warnings: OVER_GAP`(저장은 됨). `gapMinutes` = 그 기간 틈 — 달은 이번 주 틈 × 날수/7 어림(10-25 결정, ④ 월간에서 정확히), 시간표 없으면 null·경고 없음. 횟수+최소만 `minSessionMinutes`(1~1440) 필수, 나머지는 보내면 400. 목표는 1 이상(0 은 습관만), 상한 분 44640·회 1000. 남의·없는 카테고리 404 (10-25) |
| PATCH | /v1/challenges/{id} | `{ name?, categoryId?(null = 없음), whenHint?, repeats?, measure?, target?, minSessionMinutes? }` 보낸 칸만 | 13 | W challenges, member_periods / R records | ① | 만든 사람만(남의 것·끝낸 것은 404). 빈 몸 400. **기간·scope는 못 바꿈**(보내면 400) — 새로 만든다. 응답은 ChallengeDto(이번 기간 `myPeriod` 포함) (10-25) (11-10 #165) **재는 법(`measure`)은 아직 안 쓴 혼자 챌린지만** — 기록(지운 것 빼고, 켜진 타이머 포함)이 하나도 없고 확정된 기간도 없을 때. 아니면 409 `CHALLENGE_STARTED`, 그룹 챌린지는 400(멤버마다 목표가 그 단위라). 단위가 바뀌므로 `target` 필수(`minSessionMinutes` 는 count_min 일 때만 — 만들기와 같은 검사) → 확정 안 된 내 기간 목표 전부를 이 값으로. `target`·`minSessionMinutes` 를 `measure` 없이 보내면 400(목표는 PUT …/target) |
| DELETE | /v1/challenges/{id} | 끝내기(보관 `archived_at`). 기록은 남음 | 13 | W challenges | ① | 만든 사람만. 204, 멱등(남의 것·이미 끝낸 것도 204 — 있다는 것도 안 알림). 13번 수정 모드의 "끝내기" (10-25). 그룹 챌린지는 모두에게 끝남 — 멤버 혼자 빠지기는 #41 나가기(11-02) |
| PUT | /v1/challenges/{id}/periods/{start}/target | 내 기간 목표 설정·수정 `{ target, minSessionMinutes?, monthlyGoalId? }`(#37 — null 이면 연결 풀기, 안 보내면 그대로) | 8, 13 | W member_periods(upsert, 행 잠금) / R challenge_members | ① | `{start}` = 그 챌린지 기간의 시작일(주는 KST 월요일, 달은 1일)이고 이번 기간·다음 기간만 — 아니면 400(틈 계산이 주 행을 만들어서 아무 날짜나 못 받게, 리뷰 10-25). 응답은 POST 와 같은 `{ challenge, warnings, gapMinutes }`. 확정된 기간 409 `PERIOD_FINALIZED` (10-25). (#38) 만든 사람이 아니어도 **참여 중이면** 자기 목표를 고침(목표는 각자) |
| POST | /v1/weeks/{week}/continue | 지난 기간 "이어하기"(`repeats=true`, 그 주 전에 끝난 가장 최근 기간의 `outcome<>'stop'`, 이번 기간 목표 없음)를 같은 목표로 이번 기간에 깔기 | 8 | R member_periods(지난) / W member_periods | ① | 멱등(`UNIQUE (member_id, period_start)`). 이번 주·다음 주만(지난 주면 400 — 확정 안 된 기간이 생기지 않게). 200, 응답은 GET /challenges 와 같음. 경로는 weeks 밑이지만 challenges 모듈 소유(10-25). (11-03 #37) 새 기간 행은 바로 앞 기간의 월 목표 연결을 **같은 달이면** 이어받는다(`inheritMonthlyGoal` — 이어하기·회고 '다음 주로'·목표 정하기·기록이 행을 만들 때). 달이 바뀌면 안 이어받음 |
| POST | /v1/challenges/{id}/members | 그룹 챌린지 참여 + 이번 기간 내 목표 `{ target, minSessionMinutes? }` | 12, 13 | W challenge_members, member_periods / R group_members, challenges | 6-1 | (#38, 11-02) 그 그룹의 지금 멤버만 — 혼자·끝낸 챌린지·남의 그룹은 404. 첫 참여 201, 이미 참여면 200 이고 아무것도 안 바꿈(목표는 PUT …/target). 나갔다(#41 `left_at`) 다시 오면 같은 참여 행을 되살리고 보낸 목표를 이번 기간에 둠(확정 전이면 덮음, 지난 기록이 그 행에). 그룹 밖이면 목표 검사보다 먼저 404 — 없음·끝남·혼자·남의 그룹 모두 같은 문구(있는지·측정을 알리지 않게, 리뷰 11-02). 응답은 POST /challenges 와 같은 모양 |

### dismissals (1)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| POST | /v1/dismissals | "괜찮아요": `{ "key": "suggest:ai_trend" \| "invite:<challenge_id>", "week": "current" }` | 8, 12 | W suggestion_dismissals | ④ | 앱 제안 거절과 그룹 챌린지 초대 띠 거절을 같이. 주마다 키가 새로 → 다음 주엔 다시 뜰 수 있음. (11-04 #35) 지금은 `suggest:<key>` 만(초대 띠는 그 이슈), `week` 는 'current' 만, 204·멱등. challenges 모듈 소유 |

### records — 기록·타이머·sync (8)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| GET | /v1/today | **오늘 묶음**: 오늘 틈 몫·오늘 비는 구간 `todayPieces`(30분 이상, `{ startMin, endMin, bundle, filledMinutes }` — 채운 분은 끝난 기록만·겹침 한 번, 11-02 #96)·이번 주 남은 틈, 연속(확정값 + 이번 주), 챌린지 진행(위 3개), 제안 한 줄, 켜진 타이머, 챌린지별 "방금 끝" 추정 길이, 마지막 기록 챌린지, 조정안(뜰 때만), 쉬어가는 주, 빈 상태 플래그·유형 추천, (켜진 타이머는 어느 기기에서 켰든 같음), `server_now` | 9, 11, 19, 23, 24 | R users, user_weeks, timetable_blocks, week_exceptions, week_shifts, challenges, challenge_members, member_periods, records / W user_weeks(get-or-create) | ① | 요청 하나(Render 깨는 동안 여러 개면 더 느림). 추정 길이를 내려줘야 오프라인 "방금 끝"이 됨. (10-26) records 모듈 소유. 응답 `{ date, weekStart, adjustment(목표 조정 제안 — 11-03 #33. `challenges/adjust.ts`: A 이번 주만 다른 일정으로 틈이 줄었을 때(기준 = 마지막 조정 때 틈, 없으면 예외 없는 틈) 또는 B 목요일부터 남은 목표(분)가 남은 틈(지금~일요일)보다 클 때. 남은 진행 × 줄어든 비율(A·B 중 작은 쪽), 시간 10분·횟수 반올림, 횟수만·습관 그대로, 주 챌린지만. 쉬는 주·'그대로' 고른 주·확정된 주·줄일 게 없으면 null. `{ reason: gap_cut·behind, cutMinutes, label, moreLabels, gapMinutes, futureGapMinutes, items[{ challengeId, name, measure, isGroup, minSessionMinutes, progress, from, to, remainFromMinutes, remainToMinutes }] }`), isRest(이번 주 쉬어가기 — 11-03 #34. 앱은 주 챌린지 진행 대신 '이번 주는 쉬어가요 · 다시 시작', 달 챌린지 `target` 은 줄인 값), todayGapMinutes(요일별 틈), weekGapMinutes, weekFilledMinutes(요일별 채운 틈 월~일 7칸 — 그날 틈 구간과 겹친 기록, 겹침 한 번. 이번 주 탭 막대 초록, 11-10 #149. 시간표 없으면 null), weekPieces(이번 주 틈 조각 전부 `{ weekday, startMin, endMin, filledMinutes }` — 요일·시각 순, 채운 분은 todayPieces 와 같은 규칙. 이번 주 탭 한 주 지도 · 고른 날 칩, 11-10 #168. weekFilledMinutes = 요일별 합. 시간표 없으면 []), weekRemainingMinutes(= 이번 주 틈 − 이번 주 기록 겹침 합침, 결정 10-26), streakWeeks(확정된 주는 저장 연속, 그 뒤는 기록으로 — 이번 주 없으면 지난 주부터, 10-26), reviewPrompt(`{ week, kind: this·last }` — 일요일 18시 뒤 이번 주, 월요일엔 회고 안 한 지난주 — 화요일부터는 null(11-09 #141). 그 주에 주 챌린지가 있었을 때만, 10-26), lastChallengeId, suggestion(지금 틈 조각 묶음에 when_hint 걸린 챌린지 있을 때만), empty: no_timetable·no_challenges·null, challenges: [{ id, name, measure, period, isHabit, whenHint, groupName, target, minSessionMinutes, progress, estimateMinutes, lastRecordedAt }] (남은 비율 큰 순. whenHint = 홈 '지금' 태그 — 11-09 #147. groupName = 그룹 챌린지면 그룹 이름, 아니면 null — 홈 줄 · 기록 바 태그로 같은 이름 둘 구분, 11-10 #163), timer: { id, challengeId, challengeName, measure, isHabit, startedAt, estimateMinutes } | null (10-26) }`. 집계는 `review/aggregate.ts`. 조정안·쉬어가기·유형 추천은 ④(추천은 폰) |
| GET | /v1/records?week=&challengeId= | 그 주 내 기록 목록(그 주와 겹치는 것 — 주를 넘는 기록은 두 주 다, 0분 기록은 그 시각이 든 주, 월 00:00 정각에 끝난 건 두 주 다(횟수는 이번 주로 셈). 끝난 시각 최근 것부터, 11-02 #26) + 기록마다 `overlapIds` | 9, 10, 16 | R records, challenge_members, challenges | ① | 지운 것·켜진 타이머 제외. `week` 없으면 이번 주(current). 응답 `{ weekStart, records: [{ id, challengeId, challengeName, startedAt, endedAt, qty, source, rev, minutes, overlapIds }] }`. 최대 500 (10-26) |
| POST | /v1/records | 기록 `{ clientEventId, challengeId, endedAt?(기본 지금), startedAt? 또는 minutes?(+N분), qty?(횟수 개수), source?(tap·plus) }`. 둘 다 없으면 "방금 끝" — 서버가 길이 추정(1회 최소 → 최근 3번 평균 5분 단위 → 30분, 횟수만·습관은 0분) | 9, 19 | R challenge_members / W records, member_periods(get-or-create — 그 기간 목표 행이 없으면 지난 목표(없으면 0)로) | ① | **멱등**: 201 `{ record, warnings, duplicate }` — 같은 ID 재전송이면 `duplicate: true` 로 기존 행. 1행 그대로 저장(자정·주 넘어도). 시각은 시간대(Z·+09:00)가 있는 ISO 만(없으면 400). 이번 주·지난 주 것만(더 옛날은 400 — 지난 기간 목표 행이 몰래 생기지 않게). 목표 행 get-or-create 의 목표는 반복 챌린지면 바로 앞 기간 값, 아니면 0(회고 '여기까지'는 못 채운 양만 안 넘김 — 챌린지 끝 아님, 리뷰 10-26). 마감 지난 기간이면 0. `endedAt` 이 서버보다 2분 넘게 앞서면 422 `FUTURE_TIME`, 24시간 넘으면 422 `TIMER_TOO_LONG`, 시간 챌린지에 qty 는 400. 겹침은 `warnings: [{ code: OVERLAP, recordIds }]`(tstzrange `&&`, 0분 기록은 안 겹침). 마감 지난 주·기간이면 `{ code: LATE_FOR_FINALIZED, recordIds: [] }`(10-26). 타이머가 켜져 있어도 막지 않는다 — 겹치면 OVERLAP 만(켜진 타이머는 겹침·진행에 안 들어감, 10-26 결정). (11-02) 앱은 이걸 더 이상 부르지 않는다 — 기록 쓰기는 전부 큐 → `POST /records/sync`(서버가 항목마다 이 함수를 부름) |
| PATCH | /v1/records/{id} | `{ baseRev, challengeId?, endedAt?, startedAt? 또는 minutes?, qty? }` 보낸 칸만. 끝만 옮기면 길이 유지 | 10, 24 | W records, member_periods(get-or-create) / R challenge_members | ① | 행 잠금 뒤 `baseRev = rev` 일 때만 반영하고 rev+1, `source=edit`. 켜진 타이머는 404(끄기는 `/timer/stop`). 바꿀 칸 없이 오면 rev 를 안 올리고 200 + 그대로(11-02). 다르면 409 `RECORD_CONFLICT` + `details.record` 서버본. 챌린지 바꾸면 서버가 새 `member_id` 찾음(내 것·끝내지 않은 것만, 아니면 404). 시각 규칙은 POST 와 같음(시간대 필수·이번 주·지난 주·미래 422). 겹침 `warnings: OVERLAP`. 마감 지난 주·기간이면 저장하고 `warnings: LATE_FOR_FINALIZED`(확정 숫자 그대로) (10-26) |
| DELETE | /v1/records/{id} | 삭제(`deleted_at`). 토스트 "되돌리기"와 켜진 타이머 "안 함"(24번)도 이것 — 켜진 타이머면 대기 중 타이머 알림도 취소(③) | 9, 10, 24 | W records | ① | 204, 멱등(남의 것·이미 지운 것도 204). 30일 뒤 실제 삭제는 정리 크론(11-04 #124) |
| POST | /v1/timer | 타이머 시작: `{ clientEventId, challengeId }` → 서버 시각으로 `ended_at` 빈 행 | 9 | W records, member_periods(get-or-create) | ② | 횟수만·습관 챌린지는 400 `VALIDATION`(타이머 없음, 11-02). 201 `{ timer, duplicate }` — 같은 ID 재전송이면 `duplicate: true`(그사이 꺼졌으면 `timer: null`). 켜진 게 있으면 409 `TIMER_RUNNING` + `details.timer`(한 사람당 하나, 부분 UNIQUE `uq_records_running_timer`). 타이머 알림이 켜져 있고 기기가 있으면 `scheduleTimer` 로 2·4시간 두 줄(#29 — 같은 트랜잭션 아님, 발송 때 타이머를 다시 확인) |
| POST | /v1/timer/stop | 타이머 끝: `{ recordId, endedAt? }`(없으면 서버 지금 / 24번이면 고친 시각) | 9, 24 | W records(조건부 UPDATE), member_periods(get-or-create) | ② | 200 `RecordResultDto`(+ warnings). 이미 꺼졌으면 200 + 그 행 `duplicate: true`, 지운 것·남의 것 404. 24시간 넘으면 422 `TIMER_TOO_LONG`, 시작보다 앞이면 400, 서버보다 2분 넘게 미래면 422 `FUTURE_TIME`, 끝이 지난 주보다 옛날이면 400. 대기 타이머 알림 취소(`cancelTimer`, #29) |
| POST | /v1/records/sync | 오프라인 일괄: `events[]` = `{ op(create·update·delete·timer_stop), clientEventId, recordId? 또는 targetClientEventId?(update·delete — 만든 create 의 ID), baseRev?, challengeId?, startedAt?, endedAt?(누른 시각), minutes?, qty?, source? }` → 200 `{ results: [{ clientEventId, status(created·duplicate·updated·deleted·conflict·rejected), record?, warnings?, error? }] }` 보낸 순서대로 | 23 | W records, member_periods / R challenge_members | ② | (11-02 구현) 항목마다 기존 함수(POST /records · PATCH · DELETE · /timer/stop)를 따로 불러 하나 거절돼도 나머지 진행. 칸 검사도 항목마다 — 틀리면 그 항목만 `rejected`(VALIDATION), 모르는 칸은 버림(옛 앱 큐 하위 호환, 요청 전체 400 이면 큐가 영영 못 빠져서). 4xx 는 그 항목 rejected, 5xx 는 요청 전체 실패(폰이 큐 그대로 두고 다시). conflict = 서버 최신본 `record`. 같은 delete·timer_stop 을 다시 보내도 deleted·duplicate. create·timer_stop 은 endedAt 필수. 제약 위반·행 없음도 그 항목만 rejected. 최대 100건(넘으면 400). 타이머 시작은 안 받음(rejected) |

### plans — 틈 계획 (4, 12-04 #207)

틈에 할 일을 미리 정해 둔 것. 틈 계산 · 채움 · 확정 숫자와는 무관하다(보여 주기만) — 계획대로 안 해도 숫자는 기록으로만 정해진다.

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| GET | /v1/plans?week=current | 그 주 계획(매주 것 + 그 주만인 것), 요일 · 시작 시각 순 | 6, 8, 9 | R plans, challenges, challenge_members, records | #207 | `{ weekStart, plans: [{ id, challengeId, challengeName, weekday(0=월), date, startMin, endMin, repeats, done }] }`. `done` = 그 날(KST) 그 챌린지의 끝난 기록이 하나라도 있음. 끝낸 · 나간 챌린지의 계획은 응답에서 빠짐(행은 남고 챌린지를 지우면 FK 따라 지워짐). `week` 는 'current'(기본) 또는 KST 월요일 |
| POST | /v1/plans | 계획 넣기 `{ challengeId, weekday, startMin, endMin, repeats }` | 6 | W plans / R challenge_members, users(행 잠금) | #207 | `repeats=false` 면 **이번 주만**(`week_start` = 이번 주 월요일), `true` 면 매주(`week_start` null). 하루 안 구간(0 ≤ 시작 < 끝 ≤ 1440), 내가 참여 중이고 끝나지 않은 챌린지만(아니면 404). 같은 주에 보이는 내 다른 계획과 같은 요일에 겹치면 409 `PLAN_OVERLAP`. 사람당 100개까지(400). 틈 밖인지는 서버가 안 본다 — 앱이 틈 칸에서만 연다. 201 `PlanDto`(GET 의 한 줄과 같은 모양) |
| PUT | /v1/plans/{id} | 보낸 칸만 `{ challengeId?, startMin?, endMin? }` | 6 | W plans | #207 | 내 계획만(404). 요일 · 반복 여부는 못 바꿈(지우고 다시). 겹침 · 챌린지 검사는 POST 와 같음. 200 `PlanDto` |
| DELETE | /v1/plans/{id} | 계획 빼기 | 6 | W plans | #207 | 내 계획만(404). 매주 계획이면 앞으로의 주에서도 빠짐. 204 |

### review — 주·월 회고 (3)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| GET | /v1/weeks/{week}/review | 의도대로 쓴 시간·기록 안 된 시간, 카테고리별 합계, 챌린지 결과(조정 이력 포함), 팀 결과, 쌓인 것(이번 달 카테고리·올해 챌린지 수), 연속·최고, 첫 주 여부, 쉬어간 주, 한 줄 조언, 확정 여부 (월 마지막 일요일 안내는 안 만듦 — 월 회고는 17번 `month`) | 15, 20 | R user_weeks, member_periods, records, challenges, categories, battles, users.best_streak | ① | 확정 뒤엔 저장값, 전엔 계산값 + "바뀔 수 있어요". 첫 주면 카테고리·팀·기록 안 된 시간 뺌. (10-26) review 모듈 소유. 응답 `{ weekStart, weekEnd, finalized, firstWeek(그 주 전에 끝난 기간 목표가 없음 — 정하기 화면과 같은 정의), isRest, gapMinutes(주 행 없으면 null), usedMinutes(그 주 기록 겹침 합침, 틈까지 — 확정 뒤 filled_minutes), unrecordedMinutes(틈 − 쓴 시간), categories[{ id, name, minutes }](대분류로 합침, 기록을 잘라 각자 더함), challenges[{ id, name, measure, period, isHabit, target, minSessionMinutes, progress, achievedRate(목표 0이면 null), shortfall, outcome, choosable(주 챌린지이고 끝내지 않은 것), archived, archivedOn(끝낸 날 KST 'YYYY-MM-DD' 또는 null — 같은 이름 챌린지와 구분, 11-11 #165) }](주 챌린지 + 그 달의 달 챌린지 진행), monthCategories(위 2개), yearChallenges, streak, bestStreak, advice, reviewedAt }`. 숫자는 마감(월 12:00) 전에 올라온 기록만 — 확정 전 계산값과 크론 결과가 같게. 이번 주인데 주 행이 없으면 만들고, 지난 주는 안 만듦. 다음 주 이후 400. 팀 결과·월 마지막 일요일은 ⑥·④ (11-04 #43) `battle` = 그 주 내 그룹 대결 결과 `{ weekStart, opponentName, myScore, theirScore, result: win·lose·draw, finalized }`(확정 전엔 집계 중 계산) 또는 null — 첫 주면 null(팀 결과 숨김 규칙). 앱은 진 팀에도 '같이 76% 채웠어요' |
| POST | /v1/weeks/{week}/review | 회고 끝내기: 챌린지별 `carry` / `stop` + 다음 주 목표 | 15, 20 | W member_periods(이번 `outcome`, 다음 주 행), user_weeks.reviewed_at | ① | 멱등(덮어씀). 안 고른 건 `stop`. 확정 뒤에도 `outcome`만은 바꿀 수 있음. (10-26) `{ choices: [{ challengeId, outcome }] }` → 응답은 GET 과 같음. 이번 주는 일요일(KST)부터, 지난 주는 언제든(아니면 400 — 주 중간에 이번 주를 닫지 못하게, 리뷰 10-26), 그 주에 고를 수 없는 챌린지(남의·끝낸·달 챌린지)가 섞이면 400. carry = 다음 주 행을 **같은 목표**로(이미 있으면 목표 0일 때만 채움) — 못 채운 양을 더하지 않고 정하기 카드에 `carried` 로 표시만(결정 10-26). stop = 못 채운 양을 안 넘김 — 반복 챌린지는 이어하기 대기에 그대로(끝내기는 archive). 이미 있는 다음 주 행은 건드리지 않음. 확정 뒤 GET 의 진행은 저장 달성률 × 목표. 달 챌린지 결과는 월 회고(④) |
| GET | /v1/months/{month}/review | 월 목표마다 연결된 기간 목표에서 쌓인 시간·횟수, 완료, 월 챌린지 결과 | 15, 17 | R monthly_goals, member_periods, records, user_weeks.is_rest | ④ | (11-05 #124) 달은 **목요일 규칙 주**(그 달에 속한 주의 첫 월요일 ~ 마지막 일요일, `period.ts monthSpan`)로 센다 — 달을 걸친 주는 통째로 목요일이 든 달에(주 기간을 달 목표에 잇는 규칙과 같음). 월 챌린지는 쉬는 주만큼 목표 줄여 계산. (11-03 #37) `{month}` = 'current'(이번 주 목요일이 든 달) · 'last' · 'YYYY-MM'(이번 달까지, 다음 달 400). 응답 `{ month, finalized(다음 달 1일 12:00 지났나), goals[{ id, sentence, target, unit, doneAt, minutes(시간 챌린지), count(횟수·습관), challenges(이름) }], challenges[{ id, name, measure, isHabit, target(쉰 주만큼 줄임), progress, achievedRate }] }`. 연결된 기간의 기록을 그 기간 ∩ 그 달 날짜로 잘라 더함, 마감 뒤 기록은 안 셈. review 모듈 `month-review.service.ts` |

### monthly-goals (4)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| GET | /v1/monthly-goals?month= | 그 달 목표(문장·숫자·단위·카테고리·완료) | 8, 17 | R monthly_goals | ④ | (11-03 #37) `month` = 'current'(기본) · 'next' · 'YYYY-MM' → `{ month, goals[{ id, month, sentence, target, unit, categoryId, doneAt }] }` 만든 순서 |
| POST | /v1/monthly-goals | 추가(`copy_from` 지난달 것) | 17 | W monthly_goals | ④ | (11-03 #37) `{ month: 'YYYY-MM', sentence(1~60), target?, unit?(minutes·count — 숫자와 함께), categoryId?, copyFrom? }` 201. 이번 달·다음 달만(400), 한 달 10개까지, `copyFrom` = 내 목표의 문장·숫자·카테고리 복사(끝냈어요는 안 옮김, 남의 것 404) |
| PATCH | /v1/monthly-goals/{id} | 수정, "완료"(`done_at`) | 17 | W monthly_goals | ④ | (11-03 #37) `{ sentence?, target?(null 이면 숫자·단위 없앰), unit?, categoryId?, done?(true·false) }`. 지난달까지만(월 회고를 다음 주에 열 수도 있어서), 더 옛날 400 |
| DELETE | /v1/monthly-goals/{id} | 삭제. 연결은 `member_periods.monthly_goal_id = null` | 17 | W monthly_goals, member_periods | ④ | (11-03 #37) 지난달까지만 지울 수 있게 해서(더 옛날 400) 지난 월 회고를 보호 — 숨김 칸은 안 둠. 연결은 FK `ON DELETE SET NULL` 이 풀어서 monthly-goals 가 member_periods 를 직접 안 씀. 204 |

### groups — 그룹·초대·응원 (7)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| GET | /v1/groups | **챌린지 탭 묶음**: 내 그룹마다 그룹 챌린지 카드(멤버별 목표·달성률 이름순, 쉬면 "—", 평균, 1명이면 평균 숨김), 받은 응원(최근). 대결은 `GET /groups/{id}/battle`(#42-44) 따로. (순위 요약·초대 띠·그 주 나간 사람은 안 만듦 — #124) | 12, 18, 21 | R groups, group_members, challenges, challenge_members, member_periods, records(합계만), user_weeks, cheers, battles, suggestion_dismissals | ⑤ | 합계 쿼리 하나 + 순위 요약은 `/rankings`와 같은 쿼리. 기록 시각 안 나감. **(#38 지금)** `{ groups: [{ id, name, inviteCode, isOwner, members: [{ nickname, isOwner, isMe }], challenges: [{ id, name, measure, period, isHabit, repeats, joined, members: [{ nickname, isMe, state: ok\|rest\|noTarget, rate }], average }] }] }` — 지금 멤버인 열린 그룹만, 들어온 순서. (#39) `members` = 그 챌린지에 참여 중이고 그룹에도 있는 사람의 **이번 기간**(주 = 이번 주, 달 = 목요일 기준 이번 달) 달성률 0~1(100%에서 멈춤, 계산은 `review/aggregate.ts` 그대로), 이름순·순위 없음. 쉬어가는 주(주 챌린지만)는 `rest`, 목표 행 없음·0 은 `noTarget` — 둘 다 평균에서 빠짐. `average` 는 `ok` 가 2명 이상일 때만. **목표 숫자·기록 시각·시간표·그룹 밖 챌린지는 안 나감**(e2e `group-progress` 권한 테스트). 달성률은 내림(다 채우기 전엔 100% 아님), 탈퇴한 사람은 빠짐(정리는 #41). 한계: 지금 기간 진행이라 자주 새로고침하면 오른 순간으로 기록한 때를 어림할 수는 있음 — 기능 성격상 받아들임(11-02). (#40) 멤버 줄에 `memberId`(응원 대상) · `cheeredToday`(오늘 내가 보낸 이모지 — 내 줄은 []), 그룹에 `cheers[{ emoji, fromNickname, challengeName, onDate }]` = 이 그룹 챌린지에서 나에게 온 것 최근 7일 새것부터 10개(보낸 사람이 탈퇴했으면 '나간 사람'). 대결·순위는 ⑤·⑥ |
| POST | /v1/groups | 그룹 만들기 `{ name(1~20) }` → GroupDto(`inviteCode` = 난수 base32 10자) | 13 | W groups, group_members | 6-1 | (#38) 만든 사람이 주인·첫 멤버(1명 허용). 201 |
| POST | /v1/groups/{id}/invite-code | 초대 링크 다시 만들기: 새 `invite_code`, 옛 링크는 바로 막힘 | 18 | W groups | 6-1 | 그룹 주인만(멤버면 403, 멤버 아니면 404). 200 `{ inviteCode }`. 링크가 엉뚱한 데 퍼졌을 때 |
| GET | /v1/invites/{code}?c= | 초대 미리보기: 초대한 사람 **닉네임**, 그룹 이름, (`c`가 있으면) 챌린지 이름 / 대결 초대면 상대 그룹·방식 | 1, 13, 14 | R groups, battles, users, challenges | 6-1 | **공개**, 최소 정보. (#38) 200 `{ groupName, inviterNickname(주인, 탈퇴면 "나간 사람"), memberCount, full, challenge: { id, name } \| null }`. `c`는 그 그룹의 끝나지 않은 챌린지일 때만(아니면·모양이 틀리면 무시). 닫힌 그룹·옛 코드·모양이 틀린 코드는 404 "끝난 초대예요"(소문자도 받음). IP당 1분 30회. 대결 초대는 ⑥ |
| POST | /v1/invites/{code}/accept | 그룹 초대: 그룹 참여(`FOR UPDATE`로 잠그고 10명 검사). 대결 초대는 11-04 #42 부터 `/battles/invite/{code}/accept` | 13, 14 | W group_members, battles / R groups(FOR UPDATE), group_members | 6-1/⑥ | 멱등. (#38) 그룹 초대 몸 `{ challengeId?, target?, minSessionMinutes? }` — `challengeId` 면 목표 필수·목표만은 400. 이미 멤버면 그대로, 나갔던 사람은 같은 행을 되살림(정원에 다시 셈), 11번째 409 `GROUP_FULL`. 챌린지는 `POST /challenges/{id}/members` 와 같은 규칙으로 같은 트랜잭션에서 참여 — 실패하면 그룹 참여도 되돌림. 200 `{ group: GroupDto, challenge: 결과 \| null }`. IP당 1분 30회. 대결은 그 그룹 주인만, 2명 이상만, 다음 주부터 |
| DELETE | /v1/groups/{id}/members/me | 그룹 나가기: 한 트랜잭션 — `group_members.left_at` + 그 그룹 챌린지 `challenge_members.left_at`, 주인이면 남은 사람 중 먼저 들어온 사람에게 넘김(내가 만든 그룹 챌린지도), 마지막이면 `closed_at` | 12 | W group_members, challenge_members, groups, challenges.owner_id | 6-1 | (#41, 11-02) 204. 내 그룹이 아니면(이미 나감·닫힘) 404. **기록·확정 숫자는 그대로**(e2e `group-leave`). 나간 뒤 그 챌린지 기록 404, 진행률·멤버 목록에서 빠짐. 이어 하려면 혼자 챌린지를 새로 만든다. 다시 초대받아 오면 같은 행을 되살림(#38). 대결 중이어도 나갈 수 있음 — 204 라 경고 자리 없음, 앱이 `GET /groups/{id}/battle` 로 보여 줌 |
| POST | /v1/cheers | 응원: `to_user_id`, `emoji`, `challenge_id`(선택 — 12번 그룹 카드에서 보내면 있음, 30번 순위에서 보내면 없음) | 12, 30 | W cheers / R challenge_members, group_members | ⑤ | **지금 같은 그룹에 있는 사람**에게만. 서버가 `member_id` 찾음(챌린지 있으면). 같은 날 같은 대상·이모지는 200. (11-03 #40 지금) 12번만: `{ memberId, emoji }` — `memberId` 는 `GET /groups` 멤버 줄의 것(챌린지 참여 id, 불투명). 이모지 4개 👏🔥💪❤️(그 밖 400), 댓글 칸 없음(보내면 400). 대상 = 그 그룹 챌린지에 지금 참여 중 + 그룹에 지금 있음 + 탈퇴 안 함, 나도 그 그룹 지금 멤버 — 아니면 404, 나에게 400. 하루(KST) 같은 이모지 두 번째는 `{ emoji, sent: false }`(에러 아님, 부분 유니크 + `ON CONFLICT DO NOTHING`). (11-05 #124) 30번 순위에서 사람에게는 `{ toUserId, emoji }`(memberId 와 둘 중 하나, 아니면 400) — 지금 같은 열린 그룹에 있는 사람만(404), `to_member` null, 같은 사람·이모지 하루 한 번(`uq_cheers_person_daily`). 받은 사람 그룹 카드 '받은 응원'에 '순위에서'(보낸 사람과 지금 같이 있는 그룹마다) |

### battles (5)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| POST | /v1/groups/{id}/battles | 대결 초대 만들기: `mode`(avg/challenge), `challenge_a` → `invite_code` | 14 | W battles(status=invited) / R group_members | ⑥ | 2명 이상(409 `GROUP_TOO_SMALL`). 초대 중 행은 `group_b`·`week_start`·`challenge_b`가 null. (11-04 #42) 몸 `{ mode, challengeId? }`(challenge 면 필수 — 내 그룹의 그룹 챌린지, 아니면 404). **그룹 주인만**(403). 한 그룹은 살아 있는 대결(초대 중·수락, 그만두지 않음, 양쪽 그룹 열림) 하나만 — 409 `BATTLE_ACTIVE`(그룹 행을 잠그고 확인). 초대 코드 12자(그룹 10자와 다른 길이), 수락은 `/battles/invite/{code}/accept`. 201 `BattleDto` (11-17 #165) 평균 모드(`avg`)는 그 그룹에 끝내지 않은 **주** 그룹 챌린지가 하나 이상 있어야 — 없으면 409 `NO_GROUP_CHALLENGE`(점수는 주 챌린지만 셈). |
| GET | /v1/groups/{id}/battle | (11-04 #42) 우리 그룹 대결 칸: 살아 있는 대결(그만뒀어도 그 주가 아직이면 `stopped: true` 로) `{ battle: { id, status, mode, weekStart, opponent: { name, memberCount } 또는 null, myChallengeName, theirChallengeName, inviteCode(초대 중 + 우리가 만든 쪽만), stopped, canStop(주인) } 또는 null }`. 그룹 멤버만(404). 점수·팀원 진행·월 순위는 #43·#44 에서 이 응답에 더함. (11-04 #43) `live`(그 주가 왔으면 — 집계 중) `{ myScore, theirScore(0~1, 팀원 평균 달성률), members[{ nickname, isMe, state: ok·rest·noTarget, rate }](우리 팀만, 이름순 — 상대 팀은 점수·인원만) }`, `lastResult`(우리 그룹의 가장 최근 확정 대결 `{ weekStart, opponentName, myScore, theirScore, result: win·lose·draw, finalized }`). (11-04 #44) 응답 옆에 `season { month, teams[{ rank, name, wins, losses, draws, isMine }] }` 또는 null — 이번 달(목요일 기준) 확정 대결로, 팀 = 우리 그룹 + 이번 달 맞붙은 그룹, 각 팀의 이번 달 확정 대결 전부로 승패. 순위: 승 많은 → 패 적은 → 평균 점수, 다 같으면 같은 순위. 대결이 끝나도 보이게 `battle` 과 나란히. 순수 함수 `battle-score.ts seasonTable` | 12, 14 | R battles, groups, challenges | ⑥ | |
| GET | /v1/battles/invite/{code} | (11-04 #42) 대결 초대 미리보기 — **로그인한 사람**(대결은 그룹 주인 일): 초대한 그룹 이름·주인 닉네임·인원·방식·챌린지 이름 + `myGroups[{ id, name, memberCount, blocked(못 하는 이유 — 초대한 그룹·2명 미만·이미 대결 중, 되면 null), challenges[{ id, name }] }]`(내가 주인인 열린 그룹). 끝난 초대 404. IP당 1분 30회 | 14 | R battles, groups, users | ⑥ | 그룹 초대(`/invites/{code}`)와 경로를 나눔 — 공개 미리보기가 아니고 코드 길이도 달라서(11-04) (11-17 #165) 평균 대결 초대면 주 그룹 챌린지가 없는 내 그룹은 `blocked` = '그룹 챌린지 없음'. |
| POST | /v1/battles/invite/{code}/accept | (11-04 #42) 수락 `{ groupId, challengeId? }`(challenge 모드면 필수) → 다음 주 월요일부터(`status=accepted`, `week_start`), 초대 코드는 지움(한 번만). 내가 주인인 그룹(403), 2명 이상(409), 이미 대결 중 409 `BATTLE_ACTIVE`, 초대한 그룹 자신 400. 두 그룹 행을 id 순서로 잠금. (11-06 #124 후속) 잠근 뒤 초대한 그룹도 다시 봄 — 그사이 1명이 됐으면 409 `GROUP_TOO_SMALL`, 지정 챌린지가 끝났으면 404(초대는 그대로) | 14 | W battles / R groups, group_members, challenges | ⑥ | (11-17 #165) 평균 대결이면 잠근 뒤 두 그룹 다 주 그룹 챌린지가 있어야 — 없으면 409 `NO_GROUP_CHALLENGE`. |
| POST | /v1/battles/{id}/stop | 그만두기: `stopped_at` → 이번 주까지만 하고 다음 주 행을 안 만듦 | 14 | W battles | ⑥ | 양쪽 그룹 주인 누구나. 멱등. (11-04 #42) 204, 멤버 아니면 404·주인 아니면 403, 초대 중이면 초대가 끝남(코드 지움) |

### rankings — 개인 순위 (1, 2026-10-19 추가 · 11-05 #124 구현)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| GET | /v1/rankings?scope=friends\|group&period=week\|month&groupId= | (11-05 #124) 이번 주·이번 달만(`at` 없음). 응답 `{ scope, period, weekStart, month, finalized, me: { rank, rate, rankChange, filledMinutes, gapMinutes, resting, hidden, lastWeekSoFar }, items[{ userId, nickname, rank, rate, isMe, rankChange }], total }`. `rankChange` = 지난주 대비 순위 변화(양수 = 올라감) — 같은 사람들로 지난주를 같은 규칙(`rank.ts`)으로 매긴 순위와 비교, 지난주 순위가 없었거나 달이면 null(11-10 #153). `lastWeekSoFar` = 지난주 나 `{ filledMinutes, rate }` — 지난주 같은 요일 · 같은 시각까지 기록(겹침 합침, 틈까지) ÷ 지난주 틈. 확정된 주도 저장값 대신 기록으로 그 시각까지만. 지난주 행 없음 · 쉼 · 틈 0 · 달이면 null(11-13 #165 — 혼자인 그룹 · 이번 주 화면 비교 줄). 친구(기본) = 나 + 지금 같은 열린 그룹 멤버 전부, 그룹 = 내 그룹만(아니면 404, groupId 없으면 400). 달 = 목요일 규칙 주 합(이번 주까지). 주 행이 없는 주는 빠짐. 계산 `rankings/rank.ts`. 개인 순위 + 내 자리. 채움률 = 채운 시간 ÷ 틈(100%에서 멈춤). 틈은 `user_weeks.gap_minutes`(주 행 만들 때 계산, 확정 전에도 있음), 채운 시간은 그 기간 기록을 **겹침 합쳐서**(`range_agg`) 더함. 확정 전이면 "집계 중", 확정 뒤엔 `filled_minutes` 저장값. `month`는 그 달 주들의 합(달을 걸친 주는 날짜로 나눔). 쉬어가는 주는 빠짐. 전체 순위(`scope=all`)는 MVP에 없음(10-20) | 12, 30 | R user_weeks, users, group_members, records(확정 전) | ⑤ | 닉네임·채움률만. `hide_from_ranking`인 사람은 목록과 인원 수 모두에서 빠짐. 친구 = **지금** 같은 그룹에 있는 사람(`left_at IS NULL`). 사용자 30명 이하라 요청마다 계산해도 쿼리 한 번 (11-17 #165) `unranked[{ userId, nickname }]` = 볼 수 있는데 순위에 없는 사람(이번 기간 주 행 없음 · 쉼 · 틈 0) — 나 · 숨긴 사람 빼고 이름순. 앱은 순위 아래 '—' 줄(3명 그룹인데 앱을 안 연 사람이 빠져 '혼자'로 보이던 것). `total` 은 그대로 순위 인원. |

### notifications — 설정·구독 (5)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| PUT | /v1/notification-prefs | 알림 5개 켜기·끄기·정시(요일은 종류마다 고정) | 5, 18, 22 | W notification_prefs, notifications(대기분 취소 후 다시 채움) | ③ | (11-04 #28) 조회는 `GET /me` 대신 아래 `GET /notification-prefs`(users 가 notifications 보다 아래라 /me 에 못 실음). 몸 `{ prefs: [{ kind, enabled, hour? }] }`(바꿀 것만, 5개 밖·같은 종류 두 번·요일 400 — 요일은 종류마다 고정) → 5개 전부 + `devices`. 바뀐 종류의 대기 알림은 취소, 다음 크론이 새 시각으로 다시 채움 |
| GET | /v1/notification-prefs | (11-04 #28) 알림 5개 설정(없으면 기본값) `{ prefs[{ kind, enabled, weekday, hour }], devices(내 구독 기기 수) }` | 5, 18 | R notification_prefs, push_subscriptions | ③ | |
| PUT | /v1/push-subscriptions | 이 기기 구독 upsert(`token`, `platform`) + `last_seen_at` | 5, 22 | W push_subscriptions | ③ | token 기준 멱등. 실패하면 다음 접속 때 재시도. (11-04 #28) `{ token: 'ExponentPushToken[…]', platform: ios·android }`(웹 푸시 없음 — web 400) → 204. 다른 계정의 토큰이면 그 계정이 탈퇴·막힘·30일 넘게 안 옴(토큰 수명 — 앱이 지울 수 없음)일 때만 옮기고, 아니면 409 `PUSH_TOKEN_TAKEN`. 토큰만 알면 남의 폰 구독을 가져가 알림을 끊을 수 있어서 (11-06 #124 후속). 앱은 남은 지우기(오프라인 로그아웃)를 먼저 해 보고 부름 |
| DELETE | /v1/push-subscriptions?token= | 이 기기 구독 삭제(로그아웃·끄기) | 18 | W push_subscriptions | ③ | 로그인 필요, **내 구독일 때만** 지움(남의 토큰이면 404). (11-04 #28) 204. 앱 로그아웃이 먼저 부름. (11-05 #124) 오프라인이라 못 지우면 기기가 {토큰, 그때 로그인 토큰}을 기억해 두고 다음에 앱을 열 때 다시 부름(401·404 면 끝) |
| POST | /v1/push-subscriptions/test | (11-04 #28) 테스트 알림 — 내 기기 전부에 바로(큐 안 거침) → `{ sent, failed }`, 지워진 앱이면 구독도 지움. 1분 5번 | 5, 18 | R/W push_subscriptions | ③ | 끝 기준('켜면 테스트 알림이 폰에 온다')용 |

### inquiries — 문의 (2)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| GET | /v1/inquiries | 내 문의 목록(접수/답변 완료/확인, 답변 펼침) | 25 | R inquiries | ① | 커서. 내 것만. 답 없이 닫힌 건 폰이 '확인'(10-26) |
| POST | /v1/inquiries | 문의 보내기: `kind`(bug·idea·other)·`body`(앞뒤 공백 자름, 1~2000자). 기기는 `X-Client` 헤더(→ `client`), 브라우저는 `User-Agent`(→ `user_agent`, 300자까지) — 둘 다 서버가 채움 | 25 | W inquiries | ① | 201 문의 한 줄. **1분 5회**(IP, 6번째 429). (10-26) `app_version` 칸 대신 `client` — X-Client 에 버전이 이미 있음 |

### admin — 관리자 (8)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| GET | /v1/admin/users?q=&limit=&cursor= | `{ summary: { users(탈퇴 빼고), recordedThisWeek(KST 월 00:00 ~ 다음 월 00:00 에 시작한 기록이 있는 사람 수, 탈퇴 빼고), openInquiries }, items, nextCursor }`. 줄: 닉네임(탈퇴면 "나간 사람")·이름·이메일·role·가입·마지막 접속·막힘·탈퇴·`challengeCount`(끝낸 챌린지·나간 참여 빼고). `q` 는 닉네임·이름·이메일 일부(대소문자 무시, `%`·`_` 는 글자 그대로, 50자까지, 탈퇴자는 닉네임으로 안 걸림) | 26 | R users, challenge_members, challenges, records(사람 수만), inquiries | ① | 커서(가입 새것부터). 기록 시각·챌린지 이름 안 나감. 그룹 수는 그룹이 생기는 ⑤에서 |
| GET | /v1/admin/crons | `[{ name, lastRunAt, lastOk, warn }]` — `finalize_week`·`cleanup`·`dispatch` 세 개. `warn` = 마지막 실패 · 확정·정리 8일 / 발송 2시간 넘게 안 돎 · 한 번도 안 돎(null) | 26 | R cron_runs | ① | 배열이라 `server_now` 없음. 26번 위 카드(10-26). 28번 알림 화면도 같은 dispatch 상태를 보여 줌(#29) |
| POST | /v1/admin/users/{id}/withdraw | (11-06 #124 후속) 막힌 사람 대신 탈퇴 `{ reason? }` → 204. `DELETE /me` 와 같은 정리를 한 트랜잭션에서 + `admin_actions`(`withdraw_user`, 이유) | 26 | W users 외 탈퇴 정리 표 전부, admin_actions | ① | 막히면 로그인이 안 돼 스스로 탈퇴를 못 해서 — 삭제 요청은 문의로 받아 여기서. 막히지 않은 사람 400 `VALIDATION`(본인이 설정에서), 내 계정 409 `ADMIN_SELF`, 없는 사람 404, 이미 탈퇴면 기록 없이 204 |
| PATCH | /v1/admin/users/{id} | 로그인 막기/풀기(`disabled`), `role` 바꾸기, `reason`(기록용). 같은 트랜잭션에서 `admin_actions`(전·후·이유). 이미 그 상태면 기록 없이 200 | 26 | W users, admin_actions | ① | 바꿀 칸이 없으면 400 `VALIDATION`. 응답은 그 사용자 한 줄(닉네임·role·막힘·탈퇴·마지막 접속). 자기 계정은 409 `ADMIN_SELF`(막기·내리기 둘 다, 이미 그 상태면 200). 행위자·대상 두 행을 id 순으로 잠그고 행위자가 아직 관리자인지 다시 봄(아니면 404) — 서로를 동시에 내려 관리자 0명이 되는 일 방지. 탈퇴한 사람은 404(막기와 섞지 않음). 막아도 `token_version`은 그대로 — 가드가 요청마다 보니 다음 요청부터 403, 풀면 같은 토큰이 다시 됨 (10-25) |
| GET | /v1/admin/inquiries?status= | 상태별 문의(종류·보낸 사람·시각·`client`·`userAgent`·답변). `status` 기본 `open` | 26, 27 | R inquiries, users | ① | 커서. 탈퇴자는 "나간 사람"(문의는 남음) |
| PATCH | /v1/admin/inquiries/{id} | `{ answer }` 답변 보내기(→ `answered`, 이미 답했으면 덮어씀, 닫힌 문의에 새 답이면 다시 `answered`, `null` 은 400) 또는 `{ close: true }` 닫기(→ `closed`, 답변은 그대로) — 한 번에 하나 | 27 | W inquiries, admin_actions | ① | 둘 다·둘 다 없음 400 `VALIDATION`, 없는 문의 404. 행 잠금 + 같은 트랜잭션에서 `admin_actions`(`answer_inquiry`·`close_inquiry`, 전·후). 같은 답·이미 닫힘이면 기록 없이 200. 응답은 관리자 목록 한 줄 (10-26) |
| GET | /v1/admin/notifications?status= | 크론 상태(마지막 실행·정상/경고) + 최근 24시간 개수 + 상태별 목록(종류·사람·예정 시각·시도·만료) | 28 | R notifications(`last_error` 포함), users, cron_runs | ③ | 크론 정상/경고 = `cron_runs.last_ok`와 `last_run_at`이 2시간 안인지. (11-04 #29) 커서 없이 그 상태 최근 100개(대기는 보낼 시각 순) — `status` = pending(기본)·failed·sent·canceled. 응답 `{ cron, counts: { sent(24시간), pending, failed(24시간) }, items[{ id, kind, nickname, sendAt, expiresAt, status, attempts, sentAt, lastError, expired }] }` |
| PATCH | /v1/admin/notifications/{id} | `{ "action": "resend" \| "cancel" }` — 다시 보내기는 `failed`→`pending`·`attempts=0` | 28 | W notifications, admin_actions | ③ | 만료(`expires_at <= now()`)면 409 `NOTIFICATION_EXPIRED`. (11-04 #29) 204. 다시 보내기는 실패·취소 것만, 취소는 대기·실패 것만(400). 쓰기는 notifications 서비스(`adminChange`) + admin_actions 같은 트랜잭션 |
| GET | /v1/admin/login-events?userId=&result=&limit=&cursor= | 로그인 기록(시각·닉네임·기기 `X-Client`·IP 뒷자리 가림 `203.0.x.x`·결과·이유). 이유 `google_token`(구글 토큰 불량, user_id null) · `link_code`(연결 코드 틀림, user_id null, 10-26) · `disabled` · `deleted`(아는 사람이라 user_id 있음, 10-25) | 26, 29 | R login_events, users | ① | 커서(`nextCursor`). `limit` 기본 50·최대 100. IPv6 는 앞 두 묶음만. 90일만 있음 |

### internal — 크론 (3)

| 메서드 | 경로 | 하는 일 | 화면 | 읽고 쓰는 테이블 | 순서 | 비고 |
|---|---|---|---|---|---|---|
| POST | /v1/internal/notifications/dispatch | **알림 발송**: 다가올 알림 채우기 → 보낼 것 `SKIP LOCKED`로 집어 보내기 → 만료·멈춘 것 정리 | — | R notification_prefs, push_subscriptions, records / W notifications, push_subscriptions(DeviceNotRegistered 삭제) | ③ | (11-04 #29 구현) `X-Cron-Secret`. cron-job.org 매시 5분. 겹쳐 불려도 두 번 안 감(아래 3-4). 끝나면 `cron_runs('dispatch')`. 응답은 작은 한 줄 `{ ok, job, tookMs, note: '채움 n · 보냄 n · 실패 n · 취소 n · 만료 n · 복구 n' }`(#69 — cron-job.org 는 큰 응답이면 크론을 끔) |
| POST | /v1/internal/periods/finalize | **기간 확정**: 끝난 지 12시간 지난 기간(주 = 월 12:00, 달 = 다음 달 1일 12:00) 중 아직 안 된 것을 전부 한 번만 확정 → 대결 점수 → 다음 주 대결 행 | — | R records, user_weeks.gap_minutes / W user_weeks, member_periods, users.best_streak, battles, cron_runs | ① | (10-26 구현) `X-Cron-Secret`. **cron-job.org** 월 12:05·14:05 예비 + 매달 1일 12:05·14:05 KST(결정 10-26). 마감 + 5분부터 확정 — 12:00 직전 시작해 넘어 커밋된 기록을 놓치지 않게(리뷰 10-26). 놓쳐도 다음 실행이 따라잡음 — 마감 시각 이후 올라온 기록(`created_at`)은 안 셈. 할 게 없으면 바로 끝(멱등). 응답 `{ ok, job, tookMs, note: '새 주 행 n · 주 n · 기간 n · 대결 n' }`. 한 사람이라도 실패하면 나머지는 마저 하고 `cron_runs` false + 500. 대결 점수(#43)·달 목표 쉬는 주 감산(#34) 포함 |
| POST | /v1/internal/cleanup | 보존 기한 지난 행 삭제(login_events 90일 — 10-25 구현, 1000줄씩 최대 20번. 보낸·취소·실패 알림 30일(11-04 #29), 지운 기록 30일(11-04 #124, `RecordsService.cleanupDeleted`). 응답 note `login_events n줄 · 알림 n줄 · 지운 기록 n줄 삭제`), LIMIT로 나눠서 | — | W login_events(지금), cron_runs. notifications 는 ③, records 는 나중 | ① | `X-Cron-Secret`. 응답 `{ ok, job, tookMs, note }`. cron-job.org 월 12:10(10-26) |

**합계: 4 + 4 + 5 + 8 + 3 + 7 + 1 + 8 + 3 + 4 + 7 + 5 + 1 + 5 + 2 + 8 + 3 = 78줄** (11-05 #124 다시 셈 — 구현 77(rankings 포함) + 안 만든 timeline 1. 코드는 internal 빼고 openapi.json 73개)

순서별 집계는 11-02 기준이라 뺌 — 이슈 번호가 각 줄에 있음


---

## 3. 핵심 흐름

### 3-1. 오프라인 기록 업로드 (`POST /records/sync`)

```
폰            기록 쓰기는 늘 큐 → sync 한 길(온라인이어도, 코드설계 2-2). 큐 = 앱 expo-sqlite kv-store · 웹 localStorage
              +15분 → 큐에 {op:create, clientEventId:A, challengeId, endedAt:누른 시각, minutes} · 진행률 바로 반영(⏳, 근사)
              큐 합치기(아직 안 보낸 것만):
                · A 를 고침 → create A 를 최종본으로 덮음 / A 를 지움 → create A 를 큐에서 뺌
                · 서버 기록 R 을 두 번 고침 → update 하나로(처음 baseRev 유지, 바꾼 칸만 최신 값으로)
              보냈는데 응답을 못 받은 A(서버 id 모름)를 고치거나 지우면 → {op:update|delete, targetClientEventId:A}
              켜진 타이머 "끝" → {op:timer_stop, recordId:R, endedAt:누른 시각}
              누른 시각 = 폰 시각 + 마지막 /today 의 server_now 차이(폰 시계가 틀려도 FUTURE_TIME·'끝이 시작보다 앞' 안 나게)
              보냄 표시: 보내기 전에 sent, 서버에 닿지도 못한 실패(오프라인)면 되돌림 — 합치기는 안 보낸 것끼리만
연결/앱 열기  POST /v1/records/sync {events:[…]}  (최대 100건, 순서대로)
서버          항목마다 기존 함수를 따로 부름(각자 트랜잭션 — 하나 거절돼도 나머지 진행)
                ├ 칸 검사: 항목마다. 틀리면 그 항목만 rejected(VALIDATION), 모르는 칸은 버림(옛 앱 큐 하위 호환)
                ├ create·timer_stop 은 endedAt(누른 시각) 필수 — 올린 시각으로 들어가면 안 돼서
                ├ 시각 검사: endedAt > 서버+2분 → rejected(FUTURE_TIME), 지난 주보다 옛날 → rejected(VALIDATION)
                ├ create: 내 챌린지 → 참여 → member_periods get-or-create → INSERT … ON CONFLICT (user_id, client_event_id) DO NOTHING
                │        → 0행이면 duplicate(기존 행). 켜진 타이머와 시간이 겹쳐도 막지 않음(10-26, OVERLAP 경고만)
                ├ update: recordId 또는 targetClientEventId 로 대상. baseRev = rev 일 때만 반영, rev+1 → updated / 아니면 conflict(서버본)
                ├ delete: recordId 또는 targetClientEventId. baseRev 안 봄(지우기가 이김). 다시 보내도·못 찾아도 deleted
                ├ timer_stop: 3-2 조건부 UPDATE. 이미 꺼졌으면 duplicate
                └ 겹침 검사 → warnings(OVERLAP), 확정된 주면 저장 + warnings(LATE_FOR_FINALIZED)
              4xx·제약 위반·행 없음 → 그 항목 rejected. 연결 끊김 같은 5xx → 요청 전체 실패
폰            created·duplicate·updated·deleted → 큐에서 지움 · conflict → 서버본으로 교체 + 안내(뒤에서 올라간 것은 보낸 칸이 서버본과 같으면 — 응답만 못 받고 다시 보낸 내 수정 — 조용히, 다르면 '다른 기기에서 고친 내용으로 바뀐 기록 n개')
              rejected → 큐에서 지우고 "올리지 못한 기록 n개"(이유) — 다시 넣기 화면은 써보고(11-02)
              요청 전체 실패(5xx·네트워크·401·429) → 큐 그대로, 다음 기회에 다시. 100건 넘으면 100건씩 나눠서
```

### 3-2. 타이머 시작·끝 (조건부 UPDATE)

```
시작  POST /v1/timer {clientEventId, challengeId}   ※ 오프라인이면 버튼 막힘
      BEGIN
        INSERT records(user_id, member_id, client_event_id, started_at=now(), ended_at=NULL, source='timer')
          ├ UNIQUE(user_id, client_event_id) → ON CONFLICT ON CONSTRAINT 로 조용히 → 201 + 기존 행(duplicate)
          └ 부분 UNIQUE(user_id) WHERE ended_at IS NULL AND deleted_at IS NULL (uq_records_running_timer) 위반 → 409 TIMER_RUNNING + details.timer
            ※ 대상 없는 ON CONFLICT DO NOTHING 은 이 위반까지 삼켜서 쓰지 않는다
        INSERT 뒤(같은 트랜잭션 아님) timer_nag 켜져 있고 기기 있으면 notifications 두 줄 (send_at = 시작+2h, +4h, record_id)
      COMMIT  → 화면은 (폰 지금 + server_now 와의 차이) − started_at 으로 1초마다 다시 그림(lib/timer.ts)

끝    POST /v1/timer/stop {recordId, endedAt?}
      UPDATE records SET ended_at = COALESCE($t, now())          ※ rev 는 안 올림(켜진 타이머는 고치기 대상이 아니라서)
        WHERE id=$1 AND user_id=$me AND ended_at IS NULL AND deleted_at IS NULL
        ├ 1행 → 성공. 그 record_id의 pending 알림 → canceled
        └ 0행 → 다시 읽어서: 이미 꺼짐 → 200 + 그 행(다른 기기가 먼저 끔) / 없음 → 404
      UPDATE 전에 서버가 검사: 24h 넘으면 422 TIMER_TOO_LONG → 24번 시트(추정 길이로 다시). 폰은 6시간 넘으면 끄기 전에 24번을 먼저 띄운다
```

두 기기가 동시에 꺼도 `WHERE ended_at IS NULL` 때문에 먼저 온 쪽만 1행을 바꾼다. 뒤에 온 쪽은 0행 → 200 + 먼저 끈 값.

### 3-3. 주 확정 크론 (`POST /v1/internal/periods/finalize`, 월 12:05·14:05 + 매달 1일 12:05·14:05 KST — 마감은 12:00)

```
(10-26 구현: review/finalize.service.ts. 주·달을 따로 보지 않고 "마감 = 끝난 다음 날 12:00 KST 가 지난 것 중 finalized_at IS NULL 전부"로 한 규칙)
W = 마감이 지난 가장 최근 주(월 12:05 전이면 지지난주 — 5분 여유), 놓친 주는 전부 주 오름차순으로 따라잡음
1. 대상 사람마다 user_weeks(user, W) get-or-create (그 주에 앱을 안 연 사람도 — 그 주 끝 전에 가입했고 기본 시간표가 있는 사람만)
2. 한 줄(사람의 주 · 기간 하나)씩 작은 트랜잭션 — 한 번에 user_weeks·member_periods 각각 최대 2000줄, 남으면 다음 실행(14:05)이 마저:
   a. 틈: user_weeks.timetable_id + week_exceptions + week_shifts → gap_minutes (주 행의 gap_minutes 그대로 — 이번 주만 다른 일정(#30)·근무표(#31)는 PUT 때 이미 반영)
   b. 그 주 member_periods(period='week', period_start=W, finalized_at IS NULL):
      기록 합계(기간 경계로 자름 / 횟수는 끝난 시각 쪽 / count_min은 기록 전체 길이 ≥ min_session_minutes)
      achieved_rate = LEAST(합계/target, 1) (target 0이면 null — 숫자·✓ 없이 사실만, 10-26), finalized_at = now()
   c. 연속: is_rest → 지난 streak 그대로(멈춤) / 그 주 기록 ≥1 → 지난 streak+1 / 아니면 0
      users.best_streak = GREATEST(best_streak, streak)
   ※ 모든 합계는 coalesce(records.changed_at, created_at) <= 마감(W+7일 12:00 KST)인 것만 — 크론이 늦게 돌아도 결과 같음(#124). 달은 목요일 규칙 주 범위·그 끝의 마감
   d. filled_minutes = LEAST(그 주 기록을 겹침 합쳐(range_agg) 기간 경계로 자른 시간, gap_minutes)
      UPDATE user_weeks SET gap_minutes, filled_minutes, streak, finalized_at = now() WHERE … AND finalized_at IS NULL
      → 0행이면 이미 확정(다른 호출이 먼저) → 건너뜀
3. 대결: battles(week_start=W, status='accepted') → 양 팀 멤버의 확정 achieved_rate 평균(쉬는 사람 제외, mode=challenge면 지정 챌린지만) → score_a/b, status='done', finalized_at
   이어서 stopped_at IS NULL인 것마다 같은 조합으로 (week_start=W+7, status='accepted') INSERT … ON CONFLICT DO NOTHING
   (지정 챌린지가 보관됐거나 한 팀이 2명 미만이면 만들지 않음)
   (11-04 #43 구현) 기간 확정 뒤 FinalizeService 가 `BattlesService.finalizeWeek(W)` 를 부른다(battles 소유 표라 그쪽이 씀). 팀원 = 지금 그 그룹 멤버(탈퇴 안 함, 챌린지 참여를 끊은 채 다시 들어온 사람의 옛 기간은 뺌 — 그룹 진행률과 같게 (11-06 #124 후속)), 팀원 달성률 = 그 주 대결 챌린지들(평균 모드는 그 그룹의 주 챌린지 전부)의 확정 달성률 평균 — 목표 0·참여 안 함은 빠짐, 팀 점수 = 팀원 평균, 아무도 없으면 null(비김). 그 주 대결 챌린지 기간 목표가 하나라도 확정 전이면 그 대결은 건너뜀(다음 실행). 다음 주 줄 중복은 부분 유니크 `uq_battles_group_a_week (group_a, week_start) WHERE week_start IS NOT NULL AND stopped_at IS NULL` 이 막음. 순수 함수 `battles/battle-score.ts`. 응답 note 에 '대결 n'
4. 달: 지난달 1일 기준 같은 조건(다음 달 1일 12:00)이면 period='month' 행도 b와 같이, 목표는 쉬는 주만큼 줄여서
5. cron_runs('finalize_week') last_run_at = now(), last_ok = 성공 여부 (실패해도 남기고 5xx)
※ 확정 칸(user_weeks 확정값·member_periods 확정값·users.best_streak)은 review 가 사람 단위 트랜잭션에서 직접 UPDATE — 모듈 규칙의 예외(코드설계 2-1, 10-26)
※ 연속은 앞 주가 확정돼 있으면 그 저장값 + 이번 주. 오늘 화면·회고도 같은 규칙(review/aggregate.ts streakEndingAt)
```

확정 뒤 올라온 기록은 records에만 들어가고 `finalized_at` 있는 행은 다시 계산하지 않는다.

### 3-4. 알림 발송 크론 (`POST /v1/internal/notifications/dispatch`, 매시 5분)

```
1. 채우기: notification_prefs(enabled)마다 다음 발송 시각 계산(KST 요일·정시)
   INSERT notifications(user, kind, send_at, expires_at) ON CONFLICT (user_id, kind, send_at) DO NOTHING
   만료: sunday_review → 월 12:00(주 확정), monday_gap → 그날 23:59, timer_nag → 다음 알림 시각, sunday_group → 월 12:00, midweek_nudge → 그날 23:59
   (10-21) sunday_group 은 그룹 멤버인 사람만, 본문은 발송 때 그룹 집계("4명 중 3명"). midweek_nudge 는 prefs.enabled 기본 false
2. 멈춘 것 복구: status='sending' AND 15분 넘게 그대로 → 'pending'(서버가 보내다 죽은 경우)
3. 집기(짧은 트랜잭션):
   WITH c AS (SELECT id FROM notifications
              WHERE status='pending' AND send_at <= now()
                AND (expires_at IS NULL OR expires_at > now())
              ORDER BY send_at LIMIT 100 FOR UPDATE SKIP LOCKED)
   UPDATE notifications n SET status='sending', attempts = attempts+1 FROM c WHERE n.id=c.id RETURNING n.*
   → 크론이 겹쳐 돌아도 같은 행은 한쪽만 집는다. 늦게 돌면 밀린 것을 한 번에 따라잡는다
4. 보내기(트랜잭션 밖):
   timer_nag → records.ended_at IS NULL AND deleted_at IS NULL 다시 확인, 꺼졌으면 canceled
   그 사람 push_subscriptions 전부에 Expo Push API(expo-server-sdk, 100개씩 묶어 보냄)
     티켓 오류 DeviceNotRegistered → 그 구독 DELETE (영수증 조회는 MVP 뒤 — 티켓만 봐도 대부분 잡힘)
   하나라도 성공 → sent, sent_at=now() / 전부 실패 → attempts<3 이면 pending, 아니면 failed
5. 만료: status='pending' AND expires_at <= now() → canceled (월요일 알림이 화요일에 안 감)
```

(11-04 #29 구현: `notifications/notifications.service.ts dispatch`) 순서는 채우기 → 멈춘 것 복구(`claimed_at` 15분) → 만료 → 집기·보내기(100개씩 최대 10번). 채우기는 **구독이 있는 사람만**(막힘·탈퇴 아님), 설정 행이 없으면 `kinds.ts DEFAULTS`(일요일 회고 일 20시 · 월요일 틈 월 7시 · 그룹 요약 일 21시(열린 그룹 멤버만) · 주중 재촉 목 20시 기본 꺼짐), 다음 시각은 '지금 − 2시간' 이후 가장 가까운 그 요일·정시(`schedule.ts` — 20:05 에 처음 채워도 20:00 을 놓치지 않음). 문구는 보낼 때 만든다(월요일 틈은 그 주 틈, 교대근무는 '이번 주 근무표가 비어 있어요', 그룹 요약은 제목 = 그룹 이름 · 본문 '4명 중 3명 이번 주 기록', 주중 재촉은 '이번 주 남은 틈 n'. 질문 · 권유 말투 없이 사실 한 줄 — 11-12 #165). 타이머 알림은 타이머 시작 때 records 가 `scheduleTimer` 로 2·4시간 두 줄(켜져 있고 기기가 있을 때), 끄기·지우기 때 `cancelTimer`. 받을 기기가 없으면 canceled(`no_device`). 일시 실패는 3번까지 다시, 그 뒤 failed. Expo 는 `push.ts` 어댑터 하나(테스트는 바꿔 끼움).
