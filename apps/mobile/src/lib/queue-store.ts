// 기록 큐 · 마지막 /today 캐시를 두는 곳(코드설계 2-2). 웹은 localStorage — 앱은 queue-store.native.ts(expo-sqlite kv-store).
// kv.ts(토큰·테마)와 나눈 건 앱 쪽 secure-store 가 값 하나에 크기 제한이 있어서 큐·캐시를 담을 수 없어서(11-02).
function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function qGet(key: string): string | null {
  try {
    return store()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function qSet(key: string, value: string): void {
  try {
    store()?.setItem(key, value);
  } catch {
    // 꽉 찼거나 막힘 — 큐는 메모리에 남아 이번 실행 동안은 동작
  }
}
