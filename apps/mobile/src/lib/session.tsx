import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { ApiError, getMe, getTimetables, loginWithGoogle, type Me } from '@/lib/api';
import { clearToken, loadToken } from '@/lib/session-store';

type Status = 'checking' | 'out' | 'in';
type Session = {
  status: Status;
  me: Me | null;
  hasTimetable: boolean | null; // null = 아직 모름(유형을 안 골랐으면 묻지 않음)
  signIn: (idToken: string) => Promise<Me>;
  signOut: () => void;
  refresh: () => Promise<void>;
};

const Ctx = createContext<Session | null>(null);

// 시간표가 없는지는 서버가 아니라 앱이 판단한다(API.md 10-21 — auth·users 는 timetables 아래). 유형을 고른 뒤에만 묻는다.
async function loadSession(): Promise<{ me: Me; hasTimetable: boolean | null }> {
  const me = await getMe();
  if (me.types === null) return { me, hasTimetable: null };
  try {
    return { me, hasTimetable: (await getTimetables()).length > 0 };
  } catch (e) {
    // 시간표 목록만 실패하면 로그인은 유지하고 '모름'으로 둔다(다음에 다시 묻는다). 토큰 문제면 위로.
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) throw e;
    return { me, hasTimetable: null };
  }
}

// 루트에서 한 번: 토큰 → /me. 화면은 "내가 누구인지" 다시 묻지 않는다 (코드설계 3장 — Context 는 이것 하나만).
export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>(loadToken() ? 'checking' : 'out');
  const [me, setMe] = useState<Me | null>(null);
  const [hasTimetable, setHasTimetable] = useState<boolean | null>(null);

  const refresh = useCallback(async () => {
    try {
      const s = await loadSession();
      setMe(s.me);
      setHasTimetable(s.hasTimetable);
      setStatus('in');
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) clearToken();
      setMe(null);
      setHasTimetable(null);
      setStatus('out');
    }
  }, []);

  useEffect(() => {
    if (!loadToken()) return;
    void Promise.resolve().then(refresh); // 동기 setState 피하기 (react-hooks/set-state-in-effect)
  }, [refresh]);

  const signIn = useCallback(async (idToken: string) => {
    await loginWithGoogle(idToken);
    const s = await loadSession();
    setMe(s.me);
    setHasTimetable(s.hasTimetable);
    setStatus('in');
    return s.me;
  }, []);

  const signOut = useCallback(() => {
    clearToken();
    setMe(null);
    setHasTimetable(null);
    setStatus('out');
  }, []);

  const value = useMemo(
    () => ({ status, me, hasTimetable, signIn, signOut, refresh }),
    [status, me, hasTimetable, signIn, signOut, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession 은 SessionProvider 안에서만');
  return s;
}
