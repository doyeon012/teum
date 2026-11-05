import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { ApiError, getMe, getTimetables, loginWithGoogle, loginWithLinkCode, type Me } from '@/lib/api';
import { clearToken, loadToken, onAuthLost } from '@/lib/session-store';
import { disablePush } from '@/lib/push';
import { forgetToday } from '@/lib/records';

type Status = 'checking' | 'out' | 'in';
type Session = {
  status: Status;
  me: Me | null;
  hasTimetable: boolean | null; // null = 아직 모름(유형을 안 골랐으면 묻지 않음)
  signIn: (idToken: string) => Promise<Me>;
  signInWithCode: (code: string) => Promise<Me>; // 앱 연결 코드(Expo Go, #81)
  signOut: () => void;
  refresh: () => Promise<void>;
  notice: string | null; // 로그아웃된 이유(관리자가 막음). 1번 화면이 보여 주고 다음 로그인 때 지움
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
  const [notice, setNotice] = useState<string | null>(null);

  // api.ts 가 401 · LOGIN_BLOCKED 를 만나면 여기로 — 어느 화면에서든 바로 'out'(가드가 요청마다 보니 막힘도 바로 반영)
  useEffect(() => {
    onAuthLost((message) => {
      forgetToday(); // 만료·막힘으로 나가도 /today 캐시를 지움(#90 과 같은 이유, #124)
      setMe(null);
      setHasTimetable(null);
      setStatus('out');
      setNotice(message); // 막힌 게 아니면(그냥 만료) 이전 안내도 지운다
    });
    return () => onAuthLost(null);
  }, []);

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

  const finish = useCallback(async (login: Promise<unknown>) => {
    await login;
    setNotice(null);
    const s = await loadSession();
    setMe(s.me);
    setHasTimetable(s.hasTimetable);
    setStatus('in');
    return s.me;
  }, []);
  const signIn = useCallback((idToken: string) => finish(loginWithGoogle(idToken)), [finish]);
  const signInWithCode = useCallback((code: string) => finish(loginWithLinkCode(code)), [finish]);

  // 로그아웃 — 이 기기 푸시 구독을 먼저 지운다(#28, 토큰이 있어야 서버에 말할 수 있어서). 실패해도 로그아웃은 됨
  const signOut = useCallback(() => {
    const done = () => {
      clearToken();
      forgetToday();
      setMe(null);
      setHasTimetable(null);
      setStatus('out');
    };
    void disablePush().finally(done);
  }, []);

  const value = useMemo(
    () => ({ status, me, hasTimetable, signIn, signInWithCode, signOut, refresh, notice }),
    [status, me, hasTimetable, signIn, signInWithCode, signOut, refresh, notice],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession 은 SessionProvider 안에서만');
  return s;
}
