# Vercel 이 모노레포 루트를 `apps/api` 로 잡음 (2026-10-20, #11)

## 증상

Vercel 에서 teum 레포를 가져오자 설정 화면이 이렇게 채워져 있었다.

- Root Directory: `apps/api`
- Application Preset: NestJS
- Project Name: `teum-api`

웹 빌드(`apps/mobile`)를 올리려던 건데 백엔드를 올리려 했다.

## 원인

Vercel 은 레포를 훑어서 알아보는 프레임워크가 있는 폴더를 먼저 고른다. `apps/api` 의 NestJS 는 알아보고, `apps/mobile` 의 Expo 웹 빌드는 기본 프리셋이 없다.

## 해결

- Root Directory 를 `apps/mobile` 로 바꿨다. 그러자 프리셋이 Other 로 바뀌었다.
- Build Command `npx expo export --platform web`, Output Directory `dist` 를 직접 넣었다. `apps/mobile/vercel.json` 에도 같은 값을 둔다.
- 환경 변수 `EXPO_PUBLIC_API_BASE_URL` 에 Render 주소를 넣었다.

## 같이 겪은 것

- `teum.vercel.app` 은 이미 다른 사람이 쓰고 있어서 `teum-chi.vercel.app` 이 붙었다. 그래서 Render 의 `WEB_ORIGIN`(CORS)도 이 주소로 넣었다.
- 가입할 때 Pro 체험이 기본 선택이었다. Hobby 로 바꿨다.

## 배운 것

- 모노레포에서는 자동 인식 결과를 그대로 믿지 말고 루트·프리셋·이름 세 개를 꼭 확인한다.
- 실제 주소는 정해 둔 이름과 다를 수 있다. CORS 같이 주소를 적는 곳은 배포 뒤에 채운다.
