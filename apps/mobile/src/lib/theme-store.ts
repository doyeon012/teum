// 화면 테마 설정(18번): 자동 / 라이트 / 다크. 이 기기에만 저장(UI방향 "테마") — 토큰과 같은 방식(session-store).
// 웹은 localStorage. 앱(iOS·안드로이드)은 localStorage 가 없어 항상 '자동' → ③ 앱 빌드 때 AsyncStorage 로 바꿀 자리.
export type ThemePref = 'auto' | 'light' | 'dark';
export const THEME_PREFS: { key: ThemePref; label: string }[] = [
  { key: 'auto', label: '자동' },
  { key: 'light', label: '라이트' },
  { key: 'dark', label: '다크' },
];
const KEY = 'teum.theme';

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadThemePref(): ThemePref {
  const v = store()?.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'auto'; // 없거나 못 읽으면 자동
}

export function saveThemePref(pref: ThemePref): void {
  if (pref === 'auto') store()?.removeItem(KEY);
  else store()?.setItem(KEY, pref);
}
