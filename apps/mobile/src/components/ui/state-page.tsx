import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from './button';
import { Pressable } from './pressable';
import { Text } from './text';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

type Act = { label: string; onPress: () => void };
type Props = { mark: string; title: string; body?: string; primary: Act; secondary?: Act; footer?: Act };

// 화면 하나를 다 쓰는 상태(#145) — 없는 주소 · 앱 오류. 시안 v2 '기본 화면'.
// 문구 = 무슨 일(누구 탓) + 기록은 괜찮은지 + 뭘 누를지. 오류 코드는 화면에 안 보인다.
// 그림은 이모지 대신 둥근 네모 + 기호 하나(아이콘 세트는 #143 4·6단계에서).
export function StatePage({ mark, title, body, primary, secondary, footer }: Props) {
  const c = usePalette();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={styles.box}>
        <View style={[styles.mark, { backgroundColor: c.soft }]}>
          <Text kind="hero" color="inkSub">
            {mark}
          </Text>
        </View>
        <Text kind="title2" style={styles.center} accessibilityRole="header">
          {title}
        </Text>
        {body ? (
          <Text kind="sub" color="inkSub" style={[styles.center, styles.body]}>
            {body}
          </Text>
        ) : null}
        <Button onPress={primary.onPress} style={styles.full}>
          {primary.label}
        </Button>
        {secondary ? (
          <Button kind="text" onPress={secondary.onPress}>
            {secondary.label}
          </Button>
        ) : null}
        {footer ? (
          <Pressable onPress={footer.onPress} accessibilityRole="link" hitSlop={8} style={styles.footer}>
            <Text kind="xs" color="inkSub">
              {footer.label}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', paddingHorizontal: space.xl },
  box: { alignItems: 'center', gap: space.s, width: '100%', maxWidth: 320, alignSelf: 'center' },
  mark: {
    width: 72,
    height: 72,
    borderRadius: radius.l * 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.s,
  },
  center: { textAlign: 'center' },
  body: { marginBottom: space.m },
  full: { alignSelf: 'stretch' },
  footer: { marginTop: space.l },
});
