# 틈 (teum) — 작업 규칙

모노레포: `apps/api`(NestJS 12 · TypeORM 1.1 · Postgres) · `apps/mobile`(Expo 58 · expo-router) · `docs/`.
코드 모양·폴더·테스트 기준은 **`docs/코드설계.md`**, 왜 이 스택인지는 `docs/기획노트.md` 5장.

## 이슈를 시작할 때
1. `docs/API.md` 의 그 엔드포인트 줄 · `docs/ERD.md` 의 그 테이블 · `docs/화면별데이터.md` 의 그 화면 줄을 먼저 읽는다.
2. 코드가 문서와 달라져야 하면 **문서를 먼저 고치고**(날짜 적기) 코드를 쓴다.
3. 브랜치 `feat/<이슈번호>-<slug>`, PR 하나, Squash. 커밋·push·머지는 도연 OK 뒤에.

## 지킬 것 (짧은 판 — 상세는 코드설계.md)
- api: 기능 폴더 안에 controller(검증·응답만) · service(로직·트랜잭션) · entity · e2e. 리포지토리 계층 없음. 에러는 `apiError(status, code, msg)`, 코드는 API.md 1-3 목록만.
- 테이블 변경은 `npm run migration:generate` 로만, **추가만**(서버 시작 때 자동 실행). 새 엔티티는 `db/options.ts` entities 에 추가.
- mobile: 서버 호출은 `src/lib/api.ts` 만, 타입은 `src/api/schema.d.ts`(생성) 만, 색·간격은 `theme.ts` 토큰만. 상태 라이브러리 없음.
- API 가 바뀌면 같은 PR 에서 `npm run openapi`(api) → `npm run gen:api`(mobile).
- 시간: 저장 UTC, 계산 KST, 주 = 월요일 시작. 함수는 한 곳(`common/kst.ts`).

## 머지 전 (GitHub Actions 는 계정 잠금으로 안 돎 — 로컬에서)
- api: `docker compose up -d` → `npm run lint && npm run build && npm test && npm run test:e2e`
- mobile: `npm run lint && npm run typecheck && npm run build:web`

## 운영 · 환경
- 웹 https://teum-chi.vercel.app · api https://teum-api.onrender.com (`/v1/health`) · DB Neon · 크론 cron-job.org. main 머지 = 배포.
- 로컬 DB 는 Docker(`localhost:5433`). **Neon 에 로컬·테스트를 붙이지 않는다.**
- 비밀 값 원본 `.secrets.env`(gitignore). `.env.example` 에 새 변수 추가는 같은 커밋에.
- 실패·삽질은 그날 `docs/트러블슈팅/YYYY-MM-DD_요약.md`.
