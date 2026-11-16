import { useCallback, useEffect, useRef, useState } from 'react';

type Page<T> = { items: T[]; nextCursor?: string | null };

// 커서 목록(API 1장) 한 가지 모양: 처음 장 · '더 보기' · 다시 불러오기. deps 가 바뀌면 처음부터.
// 요청은 한 번에 하나 — 새 요청이 앞 요청을 끊어서 옛 응답이 뒤에 붙지 않게(로그인 기록 리뷰 10-25 와 같은 규칙).
export function usePaged<T>(
  fn: (cursor: string | null, signal: AbortSignal) => Promise<Page<T>>,
  deps: unknown[] = [],
) {
  const [items, setItems] = useState<T[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const inflight = useRef<AbortController | null>(null);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  const load = useCallback(async (after: string | null) => {
    inflight.current?.abort();
    const ac = new AbortController();
    inflight.current = ac;
    setBusy(true);
    setError(null);
    try {
      const page = await fnRef.current(after, ac.signal);
      if (ac.signal.aborted) return;
      setItems((prev) => (after && prev ? [...prev, ...page.items] : page.items));
      setCursor(page.nextCursor ?? null);
    } catch (e) {
      if (ac.signal.aborted) return;
      setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      if (!ac.signal.aborted) setBusy(false);
    }
  }, []);

  useEffect(() => {
    let alive = true; // cleanup 이 microtask 보다 먼저 돌면 요청을 시작하지 않게(리뷰 10-26)
    void Promise.resolve().then(() => {
      if (!alive) return;
      setItems(null);
      return load(null);
    }); // setState 는 비동기 콜백 안에서 (react-hooks/set-state-in-effect)
    return () => {
      alive = false;
      inflight.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return {
    items,
    error,
    busy,
    hasMore: cursor !== null,
    more: () => void load(cursor),
    reload: () => void load(null),
    // 한 줄만 바꿀 때(답변 보낸 뒤 등) — 다시 안 불러오고 그 자리에서
    replace: (fnItem: (it: T) => T | null) =>
      setItems((prev) => (prev ? prev.map(fnItem).filter((x): x is T => x !== null) : prev)),
    // 첫 장을 아직 못 받았으면 붙이지 않고 다시 불러온다 — [새것] 한 줄만 남아 예전 것이 사라진 듯 보이지 않게(리뷰 10-26)
    prepend: (it: T) => (items ? setItems((prev) => [it, ...(prev ?? [])]) : void load(null)),
  };
}
