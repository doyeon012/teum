import * as SecureStore from 'expo-secure-store';

// 앱(iOS·안드로이드): expo-secure-store(키체인·키스토어) — Expo Go 에서도 된다(#81). 동기 API 라 웹(kv.ts)과 모양이 같다.
// 테마도 같이 둔다 — 값 하나라 AsyncStorage 를 따로 들일 값이 없음(10-26).
// 키에는 영문·숫자·. - _ 만 된다('teum.token' 은 됨).
export function kvGet(key: string): string | null {
  try {
    return SecureStore.getItem(key);
  } catch {
    return null; // 기기 잠금 상태 등 — 못 읽으면 로그아웃 상태로
  }
}

export function kvSet(key: string, value: string): void {
  SecureStore.setItem(key, value);
}

export function kvDelete(key: string): void {
  void SecureStore.deleteItemAsync(key);
}
