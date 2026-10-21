// 타입은 apps/api 의 OpenAPI 문서에서 생성한다 (npm run gen:api → src/api/schema.d.ts).
import type { components } from '@/api/schema';
import { clearToken, loadToken, saveToken } from '@/lib/session-store';

const BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

export type Health = components['schemas']['HealthDto'];
export type Me = components['schemas']['MeDto'];
export type LoginResult = components['schemas']['LoginResponseDto'];
export type UpdateMe = components['schemas']['UpdateMeDto'];

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = loadToken();
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  // 만료가 가까우면 서버가 새 토큰을 실어 보낸다(API 1-1 자동 연장).
  const renewed = res.headers.get('X-New-Token');
  if (renewed) saveToken(renewed);
  if (res.status === 401) clearToken();
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, body?.error?.code ?? 'UNKNOWN', body?.error?.message ?? `요청 실패 (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export function getHealth(signal?: AbortSignal): Promise<Health> {
  return call<Health>('/v1/health', { signal });
}

export async function loginWithGoogle(idToken: string): Promise<LoginResult> {
  const result = await call<LoginResult>('/v1/auth/google', { method: 'POST', body: JSON.stringify({ idToken }) });
  saveToken(result.token);
  return result;
}

export function getMe(signal?: AbortSignal): Promise<Me> {
  return call<Me>('/v1/me', { signal });
}

export function patchMe(body: UpdateMe): Promise<Me> {
  return call<Me>('/v1/me', { method: 'PATCH', body: JSON.stringify(body) });
}

export const apiBaseUrl = BASE_URL;
