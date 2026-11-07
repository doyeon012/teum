import { kvDelete, kvGet, kvSet } from '@/lib/kv';
import { TEUM_COLORS, type TeumColor } from '@/lib/theme';

// 화면 테마 설정(18번): 자동 / 라이트 / 다크. 이 기기에만 저장(UI방향 "테마") — 토큰과 같은 kv(웹 localStorage · 앱 secure-store).
export type ThemePref = 'auto' | 'light' | 'dark';
export const THEME_PREFS: { key: ThemePref; label: string }[] = [
  { key: 'auto', label: '자동' },
  { key: 'light', label: '라이트' },
  { key: 'dark', label: '다크' },
];
const KEY = 'teum.theme';
const COLOR_KEY = 'teum.color';

// 틈 색(#131) — 기본 초록. 모르는 값이면 초록
export function loadTeumColor(): TeumColor {
  const v = kvGet(COLOR_KEY);
  return TEUM_COLORS.some((c) => c.key === v) ? (v as TeumColor) : 'green';
}

export function saveTeumColor(color: TeumColor): void {
  if (color === 'green') kvDelete(COLOR_KEY);
  else kvSet(COLOR_KEY, color);
}

export function loadThemePref(): ThemePref {
  const v = kvGet(KEY);
  return v === 'light' || v === 'dark' ? v : 'auto'; // 없거나 못 읽으면 자동
}

export function saveThemePref(pref: ThemePref): void {
  if (pref === 'auto') kvDelete(KEY);
  else kvSet(KEY, pref);
}
