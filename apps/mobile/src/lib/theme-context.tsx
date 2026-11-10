import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';

import { colors, type TeumColor } from '@/lib/theme';
import { setTimeFormat } from '@/lib/time';
import {
  loadQuick,
  loadTeumColor,
  loadThemePref,
  loadTimeFmt,
  QUICK_SETS,
  saveQuick,
  saveTeumColor,
  saveThemePref,
  saveTimeFmt,
  type ThemePref,
  type TimeFmt,
} from '@/lib/theme-store';

type Theme = {
  pref: ThemePref;
  scheme: 'light' | 'dark';
  setPref: (p: ThemePref) => void;
  color: TeumColor; // 틈 색(#131)
  setColor: (c: TeumColor) => void;
  timeFmt: TimeFmt; // 시간 표시(#155)
  setTimeFmt: (f: TimeFmt) => void;
  quick: string; // 빠른 기록 단위 키(#155)
  quickValues: [number, number, number];
  setQuick: (k: string) => void;
};
const Ctx = createContext<Theme | null>(null);

// 설정값(이 기기) + 기기 설정 → 실제 scheme 하나. 처음 값은 렌더 전에 동기로 읽어 첫 화면이 깜빡이지 않게(UI방향 "테마").
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>(loadThemePref);
  const device = useColorScheme() === 'dark' ? 'dark' : 'light';
  const scheme = pref === 'auto' ? device : pref;
  const [color, setColorState] = useState<TeumColor>(loadTeumColor);
  const setColor = useCallback((c: TeumColor) => {
    saveTeumColor(c);
    setColorState(c);
  }, []);

  const [timeFmt, setTimeFmtState] = useState<TimeFmt>(() => {
    const f = loadTimeFmt();
    setTimeFormat(f);
    return f;
  });
  const setTimeFmt = useCallback((f: TimeFmt) => {
    saveTimeFmt(f);
    setTimeFormat(f);
    setTimeFmtState(f);
  }, []);
  const [quick, setQuickState] = useState<string>(loadQuick);
  const setQuick = useCallback((k: string) => {
    saveQuick(k);
    setQuickState(k);
  }, []);
  const quickValues = (QUICK_SETS.find((q) => q.key === quick) ?? QUICK_SETS[0]).values;

  const setPref = useCallback((p: ThemePref) => {
    saveThemePref(p);
    setPrefState(p);
  }, []);

  // 웹: 스크롤바·입력칸 기본색과 상태바(theme-color)도 따라가게
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.style.colorScheme = scheme;
    document.body.style.backgroundColor = colors[scheme].bg;
    for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      m.content = colors[pref === 'auto' ? (m.media.includes('dark') ? 'dark' : 'light') : scheme].bg;
    }
  }, [pref, scheme]);

  const value = useMemo(
    () => ({ pref, scheme, setPref, color, setColor, timeFmt, setTimeFmt, quick, quickValues, setQuick }),
    [pref, scheme, setPref, color, setColor, timeFmt, setTimeFmt, quick, quickValues, setQuick],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): Theme {
  const t = useContext(Ctx);
  if (!t) throw new Error('useTheme 은 ThemeProvider 안에서만');
  return t;
}
