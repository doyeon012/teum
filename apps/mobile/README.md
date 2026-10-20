# apps/mobile

틈 프론트 — Expo(React Native, Expo Router). 코드 하나로 iOS·안드로이드·웹.

```bash
cp .env.example .env
npm install
npx expo start      # w = 웹(localhost:8081), 폰은 Expo Go로 QR
npm run typecheck
npm run build:web   # dist/ → Vercel
```

토큰은 `src/lib/theme.ts` (원본은 `docs/UI방향.md`). 패키지는 `npx expo install` 로만 추가한다(SDK 버전 맞춤).
