import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GoogleSignIn } from '@/components/google-sign-in';
import { apiBaseUrl, getHealth, getMe, loginWithGoogle, type Health, type Me } from '@/lib/api';
import { clearToken, loadToken } from '@/lib/session';
import { fontSize, radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 뼈대 확인용 첫 화면: 앱 → api → (DB) 연결과 구글 로그인(#10)만 보여준다. 1번 로그인·9번 오늘 화면은 뒤 이슈에서.
export default function Index() {
  const c = usePalette();
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [authState, setAuthState] = useState<'checking' | 'out' | 'in' | 'busy'>(loadToken() ? 'checking' : 'out');
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    getHealth(ac.signal)
      .then(setHealth)
      .catch((e: unknown) => {
        if (!ac.signal.aborted) setHealthError(e instanceof Error ? e.message : String(e));
      });
    if (loadToken()) {
      getMe(ac.signal)
        .then((m) => {
          setMe(m);
          setAuthState('in');
        })
        .catch(() => !ac.signal.aborted && setAuthState('out'));
    }
    return () => ac.abort();
  }, []);

  const onIdToken = useCallback(async (idToken: string) => {
    setAuthState('busy');
    setAuthError(null);
    try {
      await loginWithGoogle(idToken);
      setMe(await getMe());
      setAuthState('in');
    } catch (e) {
      setAuthError(e instanceof Error ? e.message : String(e));
      setAuthState('out');
    }
  }, []);

  const logout = () => {
    clearToken();
    setMe(null);
    setAuthState('out');
  };

  const status = health
    ? `연결됨 · ${health.version}`
    : healthError
      ? `연결 안 됨 · ${healthError}`
      : '서버 깨우는 중…';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <Text style={[styles.title, { color: c.ink }]}>틈</Text>
        <Text style={[styles.body, { color: c.inkSub }]}>내 틈에 맞춰 하는 챌린지</Text>
      </View>

      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <Text style={[styles.label, { color: c.inkSub }]}>로그인</Text>
        {authState === 'in' && me ? (
          <>
            <Text style={[styles.body, { color: c.ink }]}>
              {me.nickname} · {me.name ?? '이름 없음'}
            </Text>
            <Text style={[styles.label, { color: c.inkSub }]}>{me.email}</Text>
            <Pressable onPress={logout} style={[styles.button, { borderColor: c.line }]}>
              <Text style={[styles.body, { color: c.ink }]}>로그아웃</Text>
            </Pressable>
          </>
        ) : authState === 'checking' || authState === 'busy' ? (
          <Text style={[styles.body, { color: c.inkSub }]}>확인하는 중…</Text>
        ) : (
          <>
            <GoogleSignIn onIdToken={onIdToken} />
            {authError ? <Text style={[styles.label, { color: c.inkSub }]}>{authError}</Text> : null}
          </>
        )}
      </View>

      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <Text style={[styles.label, { color: c.inkSub }]}>API</Text>
        <Text style={[styles.body, { color: health ? c.ok : c.ink }]}>{status}</Text>
        <Text style={[styles.label, { color: c.inkSub }]}>{apiBaseUrl}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: space.xl - 4, paddingTop: space.xl, gap: space.m },
  card: { borderRadius: radius.l, padding: space.l, gap: space.s },
  title: { fontSize: fontSize.hero, fontWeight: '800' },
  body: { fontSize: fontSize.body, lineHeight: fontSize.body * 1.5 },
  label: { fontSize: fontSize.xs },
  button: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
    marginTop: space.xs,
  },
});
