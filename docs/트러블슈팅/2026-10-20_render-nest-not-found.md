# Render 빌드에서 `nest: not found` (2026-10-20, #11)

## 증상

Render 첫 배포가 12초 만에 실패했다.

```
==> Running build command 'npm ci && npm run build'...
added 156 packages, and audited 157 packages in 5s
> teum-api@0.0.1 build
> nest build
sh: 1: nest: not found
==> Build failed 😞
```

로컬에서는 같은 명령이 잘 됐다.

## 원인

Render 환경 변수에 `NODE_ENV=production` 을 넣어 두었다. `npm ci` 는 `NODE_ENV=production` 이면 `devDependencies` 를 설치하지 않는다. `nest` CLI(`@nestjs/cli`)는 devDependencies 에 있어서 빌드 단계에서 사라졌다.

로그의 패키지 수가 단서였다. 실패할 때 156개, 고친 뒤 399개.

## 해결

빌드 명령을 바꿨다.

```
npm ci --include=dev && npm run build
```

실행할 때는 `node dist/main.js` 만 쓰므로 dev 패키지가 같이 깔려 있어도 동작에는 영향이 없다.

## 배운 것

- `NODE_ENV` 는 앱 실행뿐 아니라 **설치 단계**에도 영향을 준다.
- 빌드에만 필요한 도구(nest CLI, TypeScript)는 devDependencies 에 있으니, 빌드와 실행이 같은 환경 변수를 쓰는 호스팅에서는 `--include=dev` 가 필요하다.
- 다른 방법: `NODE_ENV` 를 빼고 앱 안에서 기본값을 정하거나, 빌드 도구를 dependencies 로 옮긴다. 둘 다 문서에 남긴 이유가 흐려져서 명령 한 줄 고치는 쪽을 골랐다.
