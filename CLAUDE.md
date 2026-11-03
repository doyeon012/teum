# 틈 (teum) — 작업 규칙

모노레포: `apps/api`(NestJS 12 · TypeORM 1.1 · Postgres) · `apps/mobile`(Expo 58 · expo-router) · `docs/`.
코드 모양·폴더·테스트 기준은 **`docs/코드설계.md`**, 왜 이 스택인지는 `docs/기획노트.md` 5장.

## 문서
- 계획이 바뀌면 **같은 작업 안에서** 관련 문서(API·ERD·화면별데이터·스토리보드·이슈 본문·README)를 같이 고친다. 문서에는 지금 규칙만 — 바뀐 과정은 git 기록.
- 스토리보드.html 은 대부분 CSS·JS 다. 화면 N번은 `id="sN"` 절만 읽는다.

## 이슈를 시작할 때
1. `docs/API.md` 의 그 엔드포인트 줄 · `docs/ERD.md` 의 그 테이블 · `docs/화면별데이터.md` 의 그 화면 줄을 먼저 읽는다.
2. 코드가 문서와 달라져야 하면 **문서를 먼저 고치고**(날짜 적기) 코드를 쓴다.
3. 브랜치 `feat/<이슈번호>-<slug>`, PR 하나, Squash. 커밋·push·머지는 도연 OK 뒤에.

## 지킬 것 (짧은 판 — 상세는 코드설계.md)
- api: 모듈 14개, 의존은 코드설계 2장 표의 **한 방향만**(위가 아래를 부름). 쓰기는 소유 모듈 서비스만, 읽기는 조회 메서드. 예외는 코드설계 2-1 — 읽기: 집계 모듈 admin·rankings·review + notifications 타이머 확인 + groups 의 그룹 진행률(#39)의 읽기 SQL, users 행 잠금 / 쓰기: admin 이 users 를 직접 UPDATE(막기·role), 확정 크론이 확정 칸(user_weeks·member_periods 의 확정값, users.best_streak)을 직접 UPDATE. challenges 의 그룹 멤버 확인은 group_members 읽기 SQL(groups 가 위, #38). 탈퇴(DELETE /me) 진입점은 맨 위 admin 의 AccountController — 모듈마다 정리 메서드를 한 트랜잭션에서(#90). 모듈 안은 controller(검증·응답) · service(로직·트랜잭션) · entity · e2e. 에러는 `apiError('CODE')` — 코드는 `common/errors.ts` 상수 표(= API.md 1-3)만.
- 테이블 변경은 `npm run migration:generate` 가 기본, **추가만**(서버 시작 때 자동 실행). generate 가 표현 못 하는 것(CHECK 식만 바뀜·부분 유니크·손 복합 FK)은 손으로 쓰거나 고쳐도 되고 이유를 주석에 — 손 FK 를 DROP 하자는 줄은 버린다(코드설계 2-6). 새 엔티티는 `db/options.ts` entities 에 추가.
- mobile: 서버 호출은 `lib/api.ts` + `useApi` 훅만, 타입은 `api/schema.d.ts`(생성) 만, UI 는 `components/ui/` 키트와 `theme.ts` 토큰만. 세션은 루트 Context 하나. 상태·폼 라이브러리 없음. 오프라인은 기록만 — `lib/records.ts`(쓰기 한 곳, 큐 → `/records/sync`) · `lib/sync-queue.ts` · `lib/queue-store.ts`(+`.native.ts`).
- 계산은 서버에만: 틈 = `weeks/gap.ts`, 집계 = `review/aggregate.ts` 순수 함수 하나씩. 앱은 미리보기 API 를 부른다.
- API 가 바뀌면 같은 PR 에서 `npm run openapi`(api) → `npm run gen:api`(mobile).
- 시간: 저장 UTC, 계산 KST, 주 = 월요일 시작. 타입은 셋만 — 시각 `Date`/ISO, 날짜 `'YYYY-MM-DD'`, 하루 안 시각 0~1440 분. 변환은 `common/kst.ts` 에만.

## 머지 전 (GitHub Actions 는 계정 잠금으로 안 돎 — 로컬에서)
- api: `docker compose up -d` → `npm run lint && npm run typecheck && npm run build && npm test && npm run test:e2e` (typecheck 는 test/ 까지 — build 는 src 만 봐서 테스트 타입 에러를 못 잡음, 11-02)
- mobile: `npm run lint && npm run typecheck && npm test && npm run build:web`
- 화면: 로컬(API + Docker DB + Expo 웹)을 ego-lite 로 띄워 기능 흐름 · 리뷰 지적 재현 · 고친 뒤를 직접 돌린다(320px · 라이트/다크 포함)

## 운영 · 환경
- 웹 https://teum-chi.vercel.app · api https://teum-api.onrender.com (`/v1/health`) · DB Neon · 크론 cron-job.org. main 머지 = 배포.
- 로컬 DB 는 Docker(`localhost:5433`). **Neon 에 로컬·테스트를 붙이지 않는다.**
- 비밀 값 원본 `.secrets.env`(gitignore). `.env.example` 에 새 변수 추가는 같은 커밋에.
- 실패·삽질은 그날 `docs/트러블슈팅/YYYY-MM-DD_요약.md`.
