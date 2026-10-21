import { StyleSheet, View } from 'react-native';

import { Text } from './text';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// "틈의 12%" 알약 — 이 앱의 서명. 챌린지 줄 · 만들기 · 힌트 · 순위에 같은 모양으로.
export function TeumRatio({ percent }: { percent: number }) {
  const c = usePalette();
  return (
    <View style={[styles.pill, { backgroundColor: c.soft }]}>
      <Text kind="sub" color="accent" num style={styles.text}>
        틈의 {Math.round(percent)}%
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { alignSelf: 'flex-start', borderRadius: radius.s, paddingHorizontal: space.s, paddingVertical: 2 },
  text: { fontWeight: '600' },
});
