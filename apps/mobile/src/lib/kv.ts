// 이 기기에만 두는 작은 값(토큰·테마). 웹은 localStorage — 앱(iOS·안드로이드)은 kv.native.ts(secure-store).
// 읽기가 동기라 첫 렌더에서 바로 로그인 여부를 안다(SessionProvider 첫 상태).
function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function kvGet(key: string): string | null {
  return store()?.getItem(key) ?? null;
}

export function kvSet(key: string, value: string): void {
  store()?.setItem(key, value);
}

export function kvDelete(key: string): void {
  store()?.removeItem(key);
}
