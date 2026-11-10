import { kvDelete, kvGet, kvSet } from '@/lib/kv';
import { LOOK_STYLES, type LookStyle, type Step } from '@/lib/look';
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

// 화면 시트 '세부'(#155) — 시간 표시 · 빠른 기록 단위. 이 기기에만.
export type TimeFmt = 'ko' | 'h' | 'clock';
export const TIME_FMTS: { key: TimeFmt; label: string }[] = [
  { key: 'ko', label: '2시간 30분' },
  { key: 'h', label: '2.5h' },
  { key: 'clock', label: '2:30' },
];
export const QUICK_SETS: { key: string; label: string; values: [number, number, number] }[] = [
  { key: '15', label: '+15·30', values: [15, 30, 60] },
  { key: '10', label: '+10·20', values: [10, 20, 30] },
  { key: '30', label: '+30·60', values: [30, 60, 90] },
];
const TIME_KEY = 'teum.timefmt';
const QUICK_KEY = 'teum.quick';
export function loadTimeFmt(): TimeFmt {
  const v = kvGet(TIME_KEY);
  return v === 'h' || v === 'clock' ? v : 'ko';
}
export function saveTimeFmt(v: TimeFmt): void {
  if (v === 'ko') kvDelete(TIME_KEY);
  else kvSet(TIME_KEY, v);
}
export function loadQuick(): string {
  const v = kvGet(QUICK_KEY);
  return QUICK_SETS.some((q) => q.key === v) ? (v as string) : '15';
}
export function saveQuick(v: string): void {
  if (v === '15') kvDelete(QUICK_KEY);
  else kvSet(QUICK_KEY, v);
}

// 스타일 · 글자 · 모서리 · 간격(#156). 기본(정석 · 보통)이면 지운다
const LOOK_KEY = 'teum.look';
export type LookPrefs = { style: LookStyle; size: Step; round: Step; density: Step };
export const LOOK_DEFAULT: LookPrefs = { style: 'std', size: 1, round: 1, density: 1 };
export function loadLook(): LookPrefs {
  try {
    const v = JSON.parse(kvGet(LOOK_KEY) ?? 'null') as Partial<LookPrefs> | null;
    if (!v) return LOOK_DEFAULT;
    const step = (x: unknown): Step => (x === 0 || x === 2 ? x : 1);
    return {
      style: LOOK_STYLES.some((s) => s.key === v.style) ? (v.style as LookStyle) : 'std',
      size: step(v.size),
      round: step(v.round),
      density: step(v.density),
    };
  } catch {
    return LOOK_DEFAULT; // 못 읽으면 기본
  }
}
export function saveLook(v: LookPrefs): void {
  if (JSON.stringify(v) === JSON.stringify(LOOK_DEFAULT)) kvDelete(LOOK_KEY);
  else kvSet(LOOK_KEY, JSON.stringify(v));
}
