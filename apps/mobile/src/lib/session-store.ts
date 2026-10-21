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
