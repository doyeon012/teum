// 타입은 apps/api 의 OpenAPI 문서에서 생성한다 (npm run gen:api → src/api/schema.d.ts).
import type { components } from '@/api/schema';

const BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

export type Health = components['schemas']['HealthDto'];

export async function getHealth(signal?: AbortSignal): Promise<Health> {
  const res = await fetch(`${BASE_URL}/v1/health`, { signal });
  if (!res.ok) throw new Error(`health ${res.status}`);
  return res.json();
}

export const apiBaseUrl = BASE_URL;
