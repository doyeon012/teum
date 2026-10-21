import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError } from '@/lib/api';

export type ApiState<T> = { data: T | null; error: ApiError | Error | null; loading: boolean; reload: () => void };

// 모든 화면이 서버를 부르는 한 가지 모양 (코드설계 3장). 로딩 · 에러 · 다시 불러오기. 라이브러리 아님.
export function useApi<T>(fn: (signal: AbortSignal) => Promise<T>, deps: unknown[] = []): ApiState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    const ac = new AbortController();
    // setState 는 전부 비동기 콜백 안에서 (react-hooks/set-state-in-effect)
    fnRef
      .current(ac.signal)
      .then((d) => {
        if (ac.signal.aborted) return;
        setData(d);
        setError(null);
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (ac.signal.aborted) return;
        setError(e instanceof Error ? e : new Error(String(e)));
        setLoading(false);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps]);

  const reload = useCallback(() => {
    setLoading(true);
    setTick((t) => t + 1);
  }, []);
  return { data, error, loading, reload };
}
