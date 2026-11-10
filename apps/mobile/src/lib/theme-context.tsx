import * as Font from 'expo-font';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';

import { colors, type TeumColor } from '@/lib/theme';
import { forcedScheme, lookPalette, lookScale, type LookScale } from '@/lib/look';
import { setTimeFormat } from '@/lib/time';
import {
  loadLook,
  loadQuick,
  loadTeumColor,
  loadThemePref,
  loadTimeFmt,
  QUICK_SETS,
  saveLook,
  saveQuick,
  saveTeumColor,
  saveThemePref,
  saveTimeFmt,
  type LookPrefs,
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
  look: LookPrefs; // 스타일 · 글자 · 모서리 · 간격(#156)
  setLook: (p: Partial<LookPrefs>) => void;
  scale: LookScale & { family: string | null };
};
const Ctx = createContext<Theme | null>(null);

// 설정값(이 기기) + 기기 설정 → 실제 scheme 하나. 처음 값은 렌더 전에 동기로 읽어 첫 화면이 깜빡이지 않게(UI방향 "테마").
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>(loadThemePref);
  const device = useColorScheme() === 'dark' ? 'dark' : 'light';
  const [look, setLookState] = useState<LookPrefs>(loadLook);
  const scheme = forcedScheme(look.style) ?? (pref === 'auto' ? device : pref); // 종이 · 밤은 테마를 덮음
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
  const setLook = useCallback((p: Partial<LookPrefs>) => {
    setLookState((prev) => {
      const next = { ...prev, ...p };
      saveLook(next);
      return next;
    });
  }, []);
  // 말랑 둥근 글씨(#161, Jua · OFL) — 말랑을 고를 때만 받는다(2MB). 웹도 번들 자산이라 같은 출처(CSP font-src 'self')
  const [juaReady, setJuaReady] = useState(() => Font.isLoaded('Jua'));
  useEffect(() => {
    if (look.style !== 'soft' || juaReady) return;
    let alive = true;
    Font.loadAsync({ Jua: require('../../assets/fonts/jua/Jua-Regular.ttf') })
      .then(() => alive && setJuaReady(true))
      .catch(() => undefined); // 못 받으면 기본 글씨 그대로
    return () => {
      alive = false;
    };
  }, [look.style, juaReady]);
  const scale = useMemo(
    () => ({
      ...lookScale(look.style, look.size, look.round, look.density),
      family: look.style === 'soft' && juaReady ? 'Jua' : null,
    }),
    [look, juaReady],
  );
  const quickValues = (QUICK_SETS.find((q) => q.key === quick) ?? QUICK_SETS[0]).values;

  const setPref = useCallback((p: ThemePref) => {
    saveThemePref(p);
    setPrefState(p);
  }, []);

  // 웹: 스크롤바·입력칸 기본색과 상태바(theme-color)도 따라가게
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.style.colorScheme = scheme;
    document.body.style.backgroundColor = lookPalette(colors[scheme], look.style, scheme).bg;
    for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      m.content = colors[pref === 'auto' ? (m.media.includes('dark') ? 'dark' : 'light') : scheme].bg;
    }
  }, [pref, scheme, look.style]);

  const value = useMemo(
    () => ({
      pref,
      scheme,
      setPref,
      color,
      setColor,
      timeFmt,
      setTimeFmt,
      quick,
      quickValues,
      setQuick,
      look,
      setLook,
      scale,
    }),
    [pref, scheme, setPref, color, setColor, timeFmt, setTimeFmt, quick, quickValues, setQuick, look, setLook, scale],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): Theme {
  const t = useContext(Ctx);
  if (!t) throw new Error('useTheme 은 ThemeProvider 안에서만');
  return t;
}
