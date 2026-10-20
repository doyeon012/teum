# GitHub Actions 가 "billing issue" 로 시작도 못 함 (2026-10-20, #11 · 보류)

## 증상

PR #55 와 main push 에서 `ci.yml` 의 두 작업이 2초 만에 실패했다. 실행 로그 없이 이 문구만 남았다.

```
The job was not started because your account is locked due to a billing issue.
```

## 확인한 것

| 항목 | 상태 |
|---|---|
| 플랜 | GitHub Free · Copilot Free |
| 결제 수단 | 등록 안 함 |
| 결제 내역 | 없음 (GitHub 에 돈을 낸 적이 없음) |
| 이번 달 Actions 사용량 | 0분 (무료 2,000분) |
| 예산 | Actions 등 $0 · Usage blocked (기본값, 초과 사용만 막음) |

화면 어디에도 잠긴 이유가 보이지 않았다. 빅마음 조직 레포에서는 CI 가 잘 돌았는데, 조직 레포는 조직 결제로 돌기 때문에 개인 계정 잠금이 드러나지 않았던 것으로 보인다.

## 영향

- **배포는 영향 없음.** Render·Vercel 은 GitHub 연동으로 직접 배포한다. #55 도 Actions 가 막힌 채로 운영 반영까지 됐다.
- **막힌 것:** PR 자동 검사, `finalize.yml`(주 확정 크론), `migrate.yml`(마이그레이션).
- GitHub Free 비공개 레포는 브랜치 보호·필수 상태 검사도 못 쓴다 (라이선스 화면 "Not included").

## 지금 결정

보류. 당장은 머지 전에 로컬에서 lint·빌드·테스트를 돌린다.

## 나중에 고를 것

- 주 확정을 cron-job.org 로, 마이그레이션을 서버 시작 때로 옮기기
- 잠금 풀기: GitHub 지원 문의 / 레포 공개 전환 / 카드 등록(예산 $0 유지)
- AWS 로 옮길 때는 Actions 가 배포를 맡는 경우가 많아서 그 전에 풀어 둘 것

## 배운 것

- 개인 계정과 조직 계정의 Actions 결제는 따로다. 회사에서 되던 게 개인 레포에서 안 될 수 있다.
- Render·Vercel 처럼 GitHub 연동이 내장된 호스팅은 Actions 없이도 CD 가 된다. Actions 가 꼭 필요한 건 배포 도구가 GitHub 를 안 볼 때(예: AWS)다.
