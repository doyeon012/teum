import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Text, Warn } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 앱(iOS·안드로이드) 로그인. Expo Go 에선 구글 로그인이 안 된다(돌아올 주소 exp:// 를 구글이 안 받음, #81).
// 그래서 웹에서 로그인 → 설정 '앱에 연결' 8자리 코드 → 여기 넣기. 진짜 구글 로그인은 ③ 앱 빌드에서 네이티브로.
type Props = { onIdToken: (idToken: string) => void };

export function GoogleSignIn(_props: Props) {
  const c = usePalette();
  const { signInWithCode } = useSession();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const clean = code.toUpperCase().replace(/[\s-]/g, '');

  const go = async () => {
    if (clean.length !== 8 || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await signInWithCode(clean);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '서버에 닿지 않아요. 맥과 같은 와이파이인지 봐 주세요');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text kind="sub" color="inkSub">
        웹에서 로그인한 뒤 설정 › 앱에 연결에서 받은 8자리 코드를 넣어 주세요.
      </Text>
      <TextInput
        value={code}
        onChangeText={setCode}
        placeholder="K7PQ2MXA"
        placeholderTextColor={c.inkSub}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={12}
        accessibilityLabel="연결 코드"
        onSubmitEditing={() => void go()}
        style={[styles.input, { borderColor: c.line, color: c.ink, backgroundColor: c.bg }]}
      />
      {err ? <Warn>{err}</Warn> : null}
      <Button onPress={() => void go()} disabled={clean.length !== 8 || busy} busy={busy}>
        앱에 연결
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s },
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    minHeight: 48,
    fontSize: 20,
    letterSpacing: 4,
    textAlign: 'center',
  },
});
