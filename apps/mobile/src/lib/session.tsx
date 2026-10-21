import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { ApiError, getMe, loginWithGoogle, type Me } from '@/lib/api';
import { clearToken, loadToken } from '@/lib/session-store';

type Status = 'checking' | 'out' | 'in';
type Session = {
  status: Status;
  me: Me | null;
  signIn: (idToken: string) => Promise<Me>;
  signOut: () => void;
  refresh: () => Promise<void>;
};

const Ctx = createContext<Session | null>(null);

// 루트에서 한 번: 토큰 → /me. 화면은 "내가 누구인지" 다시 묻지 않는다 (코드설계 3장 — Context 는 이것 하나만).
export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>(loadToken() ? 'checking' : 'out');
  const [me, setMe] = useState<Me | null>(null);

  const refresh = useCallback(async () => {
    try {
      setMe(await getMe());
      setStatus('in');
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) clearToken();
      setMe(null);
      setStatus('out');
    }
  }, []);

  useEffect(() => {
    if (!loadToken()) return;
    void Promise.resolve().then(refresh); // 동기 setState 피하기 (react-hooks/set-state-in-effect)
  }, [refresh]);

  const signIn = useCallback(async (idToken: string) => {
    await loginWithGoogle(idToken);
    const m = await getMe();
    setMe(m);
    setStatus('in');
    return m;
  }, []);

  const signOut = useCallback(() => {
    clearToken();
    setMe(null);
    setStatus('out');
  }, []);

  const value = useMemo(() => ({ status, me, signIn, signOut, refresh }), [status, me, signIn, signOut, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession 은 SessionProvider 안에서만');
  return s;
}
