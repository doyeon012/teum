import { type Href, router, useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { Dialog } from '@/components/ui';

type Options = {
  dirty: boolean; // 고친 게 있나 — 없으면 아무것도 안 묻는다
  onSave?: () => Promise<boolean>; // 성공하면 true. 없으면 '저장하고 나가기' 버튼이 없다
  saveLabel?: string; // 기본 '저장하고 나가기' (문의는 '보내고 나가기')
  canSave?: boolean; // 이름이 비었으면 저장 버튼을 끈다
  title?: string; // 기본 '고친 내용을 저장할까요?'
  dropLabel?: string; // 기본 '저장 안 하고 나가기'
};

// 고치다 나갈 때 '고친 내용을 저장할까요?'(#145, 시안 v2 기본 화면).
// 뒤로 가기·스와이프·router.back 모두 usePreventRemove 가 잡는다. 웹은 새로고침·탭 닫기도 beforeunload 로 브라우저가 묻는다.
// 저장 성공·끝내기처럼 '나가도 되는' 이동은 allow(() => router.replace(...)) 로 — 막는 걸 풀고 다음 렌더에 이동한다.
export function useLeaveGuard({
  dirty,
  onSave,
  saveLabel = '저장하고 나가기',
  canSave = true,
  title = '고친 내용을 저장할까요?',
  dropLabel = '저장 안 하고 나가기',
}: Options) {
  const navigation = useNavigation();
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [bypass, setBypass] = useState(false);
  const [busy, setBusy] = useState(false);
  const next = useRef<(() => void) | null>(null);

  const leaving = useRef(false);
  // 막혔던 이동을 다시 보낸다. expo-router 의 router.replace 는 그때의 state 를 실은 REPLACE 라 나중에 다시 보내면
  // 아무 일도 안 일어난다(뒤로 갈 곳 없이 연 화면, 11-09 ego-lite) — 그땐 실린 경로로 다시 replace
  const replay = useCallback(
    (action: { type: string; payload?: object }) => {
      const path = action.type === 'REPLACE' ? leafPath((action.payload as { state?: NavState } | undefined)?.state) : null;
      if (path) router.replace(path as Href);
      else navigation.dispatch(action);
    },
    [navigation],
  );
  usePreventRemove(dirty && !bypass, ({ data }) => {
    // 나가기로 한 뒤인데 아직 막힘이 안 풀린 navigator 가 또 막았으면 묻지 않고 조금 뒤 다시 보낸다
    if (leaving.current) {
      setTimeout(() => replay(data.action), 60);
      return;
    }
    setPending(() => () => replay(data.action));
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || !dirty || bypass) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ''; // 옛 브라우저는 이 값이 있어야 묻는다
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty, bypass]);

  // 막는 걸 푼 다음에 이동(usePreventRemove 가 새 값을 본 뒤)
  useEffect(() => {
    if (!bypass || !next.current) return;
    const go = next.current;
    next.current = null;
    // 막기 해제는 부모 navigator 가 한 번 더 그려져야 반영된다 — 같은 커밋·바로 다음 틱엔 아직 막혀 있다(11-09 ego-lite).
    // 그래도 막히면 위 콜백이 다시 보낸다(leaving)
    const t = setTimeout(go, 60);
    return () => clearTimeout(t);
  }, [bypass]);

  const allow = useCallback((go: () => void) => {
    leaving.current = true;
    next.current = go;
    setBypass(true);
  }, []);

  const close = () => setPending(null);
  const leave = () => {
    const go = pending;
    setPending(null);
    if (go) allow(go);
  };
  const save = async () => {
    if (!onSave || busy) return;
    setBusy(true);
    const ok = await onSave().catch(() => false);
    setBusy(false);
    if (ok) leave();
    else close(); // 실패 문구는 화면이 보여 준다
  };

  const dialog = (
    <Dialog
      open={pending !== null}
      title={title}
      body="나가면 지금 쓴 내용이 사라져요"
      onClose={close}
      actions={[
        ...(onSave ? [{ label: saveLabel, kind: 'primary' as const, onPress: save, disabled: !canSave, busy }] : []),
        { label: dropLabel, kind: 'danger' as const, onPress: leave },
        { label: '계속 고치기', onPress: close },
      ]}
    />
  );
  return { dialog, allow };
}

type NavState = { index?: number; routes?: { path?: string; state?: NavState }[] };
// 중첩 state 의 맨 안쪽 경로('/challenges')
function leafPath(state: NavState | undefined): string | null {
  const r = state?.routes?.[state.index ?? 0];
  if (!r) return null;
  return leafPath(r.state) ?? r.path ?? null;
}
