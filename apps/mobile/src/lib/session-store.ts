// 우리 JWT 보관. 웹 빌드는 localStorage(API 1-1), 앱(iOS·안드로이드)은 expo-secure-store 로 바꿀 자리.
const KEY = 'teum.token';

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadToken(): string | null {
  return store()?.getItem(KEY) ?? null;
}

export function saveToken(token: string): void {
  store()?.setItem(KEY, token);
}

export function clearToken(): void {
  store()?.removeItem(KEY);
}

// 토큰이 더 못 쓰게 됐을 때(401 · 403 LOGIN_BLOCKED) api.ts 가 알리고 SessionProvider 가 받아 'out' 으로 바꾼다.
// Context 밖(fetch 함수)에서 상태를 건드릴 수 없어 작은 구독 하나만 둔다.
type AuthLostHandler = (message: string | null) => void;
let authLostHandler: AuthLostHandler | null = null;

export function onAuthLost(handler: AuthLostHandler | null): void {
  authLostHandler = handler;
}

export function authLost(message: string | null): void {
  clearToken();
  authLostHandler?.(message);
}
