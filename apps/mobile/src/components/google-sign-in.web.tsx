import { useEffect, useId, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { useTheme } from '@/lib/theme-context';

// 웹 빌드 전용: 구글 JS 로그인(Google Identity Services) 버튼. 누르면 구글이 ID 토큰을 준다.
// 앱(iOS·안드로이드)은 google-sign-in.tsx 쪽이 쓰인다.
const SCRIPT = 'https://accounts.google.com/gsi/client';
const CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

type Props = { onIdToken: (idToken: string) => void };

type Gsi = {
  accounts: {
    id: {
      initialize: (o: { client_id: string; callback: (r: { credential: string }) => void }) => void;
      renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
    };
  };
};

function loadScript(): Promise<Gsi> {
  const w = window as unknown as { google?: Gsi };
  if (w.google?.accounts) return Promise.resolve(w.google);
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = SCRIPT;
    el.async = true;
    el.onload = () => (w.google ? resolve(w.google) : reject(new Error('google 없음')));
    el.onerror = () => reject(new Error('구글 로그인 스크립트를 못 불러왔어요'));
    document.head.appendChild(el);
  });
}

export function GoogleSignIn({ onIdToken }: Props) {
  const boxId = `gsi-${useId().replace(/:/g, '')}`;
  const [error, setError] = useState<string | null>(CLIENT_ID ? null : 'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID 가 없어요');
  const callback = useRef(onIdToken);
  // 버튼 색 · 폭(#165 첫인상) — 라이트는 검정으로 진하게(흰 테두리는 약했음), 다크는 테두리. 폭은 칸에 맞춰(구글 최대 400)
  const { scheme } = useTheme();
  const [width, setWidth] = useState(0);
  useEffect(() => {
    callback.current = onIdToken;
  }, [onIdToken]);

  useEffect(() => {
    if (!CLIENT_ID || !width) return;
    let alive = true;
    loadScript()
      .then((google) => {
        if (!alive) return;
        google.accounts.id.initialize({ client_id: CLIENT_ID, callback: (r) => callback.current(r.credential) });
        // react-native-web 은 nativeID 를 div 의 id 로 그린다.
        const el = document.getElementById(boxId);
        if (!el) return;
        el.innerHTML = ''; // 테마 · 폭이 바뀌면 다시 그린다
        google.accounts.id.renderButton(el, {
          theme: scheme === 'dark' ? 'outline' : 'filled_black',
          size: 'large',
          shape: 'rectangular',
          text: 'continue_with',
          locale: 'ko',
          width: Math.min(400, Math.round(width)),
        });
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [boxId, scheme, width]);

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ alignItems: 'center' }}>
      <View nativeID={boxId} />
      {error ? <Text>{error}</Text> : null}
    </View>
  );
}
