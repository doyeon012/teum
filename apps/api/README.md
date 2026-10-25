# apps/api

틈 백엔드 — NestJS. 엔드포인트 목록은 `docs/API.md`, 테이블은 `docs/ERD.md`.

```bash
cp .env.example .env
npm install
npm run start:dev   # localhost:4000 · Swagger localhost:4000/docs
npm test                         # 단위 (mock)
npm run test:e2e                 # 진짜 Postgres — Docker 안 teum_test 를 만들고 마이그레이션 후 실행
npm run migration:generate -- src/migrations/<이름>   # 엔티티와 DB를 비교해 SQL 생성 (빌드 후 dist 로 실행)
npm run migration:run            # 운영 Neon 은 서버가 켜질 때 migrationsRun 으로 (Actions 잠김, 10-20)
npm run openapi                  # openapi.json → apps/mobile 에서 npm run gen:api
```

- ORM은 TypeORM 1.1. `synchronize` 는 어디서든 끔. 이름 규칙은 `src/db/naming-strategy.ts` (원본 `docs/ERD.md`).
- 엔티티·마이그레이션 경로는 `fileURLToPath` 로 만든다 — `URL.pathname` 은 한글 경로를 %EC… 로 남겨 glob이 조용히 0개를 찾는다.
- e2e 는 `test/*.e2e-spec.ts` 10개(account · admin · auth · health · internal · login-events · me · rate-limit · timetables · weeks). 엔드포인트마다 최소 1개.
