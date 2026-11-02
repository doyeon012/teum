import Storage from 'expo-sqlite/kv-store';

// 앱(iOS·안드로이드): expo-sqlite kv-store — localStorage 와 같은 동기 API 라 웹(queue-store.ts)과 모양이 같다(#25, 11-02).
export function qGet(key: string): string | null {
  try {
    return Storage.getItemSync(key);
  } catch {
    return null;
  }
}

export function qSet(key: string, value: string): void {
  try {
    Storage.setItemSync(key, value);
  } catch {
    // 못 쓰면 이번 실행 동안 메모리 큐로
  }
}
