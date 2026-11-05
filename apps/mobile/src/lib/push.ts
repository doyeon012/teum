// 웹 빌드 — 푸시 없음(웹 푸시는 안 함, 10-19). 앱은 push.native.ts.
export type PushState = 'unsupported' | 'undetermined' | 'denied' | 'granted';
export type EnableResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported' | 'denied' | 'no-project' | 'simulator' | 'error'; message?: string };

export async function pushState(): Promise<PushState> {
  return 'unsupported';
}
export async function enablePush(): Promise<EnableResult> {
  return { ok: false, reason: 'unsupported' };
}
export async function disablePush(): Promise<void> {}
export async function retryPushCleanup(): Promise<void> {}
export function savedPushToken(): string | null {
  return null;
}
export function usePushRouting(): void {}
