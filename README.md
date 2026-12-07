# 틈

> 내 틈에 맞춰 하는 챌린지 앱. 혼자 해도, 같이 해도, 팀으로 겨뤄도 된다. 강제는 없다.

시간 많은 사람이 이기는 게 아니라, **자기 틈을 잘 쓴 사람이 이긴다.**

## 지금 단계

기획 ✅ → 스토리보드 ✅ → 설계 ✅ → 뼈대 + 0원 배포 ✅ → ① 틈 보기 ✅ → ① 혼자 쓰기 ✅(마일스톤 5 닫음) → ② 타이머·자정 넘는 기록·오프라인 sync ✅(11-02 배포) → **6-1 '써볼 만하게'** (지금) — 자세한 일정은 [docs/전체일정.md](docs/전체일정.md)

## 구조

```
teum/
├── docs/          기획·스토리보드·일정·조사
├── apps/mobile/   Expo · React Native (프론트: iOS·안드로이드·웹)
├── apps/api/      NestJS (백엔드)
└── docker-compose.yml  로컬 Postgres (localhost:5433)
```

- 레포 하나에 앱 두 개(모노레포). 두 앱은 서로 코드를 직접 가져다 쓰지 않는 독립 폴더.
- 타입 공유는 공용 패키지 대신 **OpenAPI**: `apps/api`가 Swagger 문서를 만들고 `apps/mobile`이 그걸로 타입을 생성.
- 배포 0원: Vercel(`apps/mobile` 웹 빌드) · Render(`apps/api`) · Neon(Postgres) · cron-job.org(주 확정·정리 + 깨우기, 매시 알림은 ③). 앱(EAS → 스토어)은 완성 뒤 결정

## 로컬에서 돌리기

```bash
docker compose up -d                                   # Postgres :5433
cd apps/api && cp .env.example .env && npm i && npm run start:dev   # :4000, Swagger /docs
cd apps/mobile && cp .env.example .env && npm i && npx expo start  # w = 웹 :8081
```

API 타입: `apps/api`에서 `npm run openapi` → `apps/mobile`에서 `npm run gen:api`.

## 문서

| 문서 | 내용 |
|---|---|
| [기획노트](docs/기획노트.md) | 정체성·킥·MVP·기술·비용 (지금 규칙만) |
| [스토리보드](docs/스토리보드.html) | 30화면(관리자 4개 포함) + 화면 이동표 + 정책 13개 ([아티팩트로 보기](https://claude.ai/artifact/BQ9iKup8sw4czfwhefjJYY)) |
| [ERD](docs/ERD.md) | 테이블 26개, 제약·규칙 |
| [API](docs/API.md) | 엔드포인트 72개, 인증(Bearer JWT), 핵심 흐름 |
| [화면별데이터](docs/화면별데이터.md) | 30화면 ↔ API ↔ 칼럼 |
| [인프라](docs/인프라.md) | 0원 배포 구성도·환경 변수·크론·보안 체크리스트 |
| [UI방향](docs/UI방향.md) | 담백(토스 구조) · Pretendard · 강조색 #3D5BD9 · 라이트+다크 토큰 |
| [전체일정](docs/전체일정.md) | 마일스톤 0~11, 진행 기록 |
| [코드설계](docs/코드설계.md) | 모듈 경계·데이터 흐름·시간·테스트 규칙 |
| [조사](docs/조사) | 레퍼런스 앱 화면 (다른 조사 원문은 레포 밖 `teum-보관/`) |

기획이 바뀐 과정은 `git log -p docs/기획노트.md` 로 볼 수 있다.
