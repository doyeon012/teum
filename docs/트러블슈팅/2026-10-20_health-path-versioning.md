# 헬스체크 경로가 `/health` 가 아니라 `/v1/health` (2026-10-20, #11)

## 증상

인프라 문서에는 Render Health Check Path 를 `/health` 로 적어 두었다. 배포 준비 중 코드를 보니 앱은 `/v1/health` 를 부르고 있었다. 문서대로 넣었다면 Render 가 404 를 받고 서비스를 계속 비정상으로 봤을 것이다.

## 원인

`setup.ts` 에서 URI 버저닝을 켜 두었다.

```ts
app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' }); // → /v1/...
```

`defaultVersion` 때문에 버전을 안 적은 컨트롤러도 전부 `/v1` 아래로 간다. 헬스 컨트롤러도 예외가 아니다.

## 해결

- Render Health Check Path 를 `/v1/health` 로 넣었다.
- 인프라 문서의 `/health` 표기를 고쳤다.
- 크론 깨우기 주소도 `/v1/health` 로 맞춘다 (#12).

## 배운 것

- 설계 문서는 코드보다 먼저 쓰여서 틀릴 수 있다. 외부 서비스에 주소를 넣기 전에 실제로 한 번 호출해 본다.
- 헬스체크만 버전 밖에 두는 방법도 있다(`VERSION_NEUTRAL`). 지금은 경로 하나만 고치면 돼서 그대로 뒀다.
