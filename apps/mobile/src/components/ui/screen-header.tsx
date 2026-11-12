// 화면 머리 하나(11-12 도연 '상단 · 푸터 공통으로 맞춰') — 탭 · 쌓인 화면 모두 높이 40 한 줄:
// [뒤로(있으면)] 제목(title2 17) ……… [오른쪽(있으면)]. 아래 회색 한 줄(sub)은 있을 때만.
import { type Href } from 'expo-router';
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { BackButton } from './back-button';
import { Text } from './text';
import { space } from '@/lib/theme';

export function ScreenHeader({
  title,
  back,
  right,
  sub,
}: {
  title: string;
  back?: { fallback?: Href; onPress?: () => void; label?: string };
  right?: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {back ? <BackButton {...back} inline /> : null}
        <Text kind="title2" accessibilityRole="header" numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        {right}
      </View>
      {typeof sub === 'string' ? (
        <Text kind="sub" color="inkSub" num>
          {sub}
        </Text>
      ) : (
        sub
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 40 },
  title: { flex: 1, minWidth: 0 },
});
