# apps/api

틈 백엔드 — NestJS. 엔드포인트 목록은 `docs/API.md`, 테이블은 `docs/ERD.md`.

```bash
cp .env.example .env
npm install
npm run start:dev   # localhost:4000 · Swagger localhost:4000/docs
npm test && npm run test:e2e
npm run openapi     # openapi.json → apps/mobile 에서 npm run gen:api
```
