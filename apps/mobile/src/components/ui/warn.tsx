import { StyleSheet, View } from 'react-native';

import { Text } from './text';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 경고는 빨강 없이: ⓘ + soft 바탕 + ink 글자. "그대로 저장해도 돼요"처럼 알려만 준다.
export function Warn({ children }: { children: string }) {
  const c = usePalette();
  return (
    <View style={[styles.box, { backgroundColor: c.soft }]}>
      <Text kind="sub">ⓘ</Text>
      <Text kind="sub" style={styles.text}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    gap: space.s,
    borderRadius: radius.m,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
  },
  text: { flex: 1 },
});
