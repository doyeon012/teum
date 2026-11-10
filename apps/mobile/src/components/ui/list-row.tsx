import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from './pressable';
import { Text } from './text';
import { space } from '@/lib/theme';
import { useLook, usePalette } from '@/lib/use-palette';

// 카드 안 목록 한 줄(토스식, #131): 왼쪽 이름(+작은 설명) · 오른쪽 값 · ›. 줄 사이는 얇은 선(첫 줄 빼고).
export function ListRow({
  title,
  sub,
  right,
  onPress,
  first,
  a11y,
  accent,
}: {
  title: string;
  sub?: string;
  right?: ReactNode;
  onPress?: () => void;
  first?: boolean;
  a11y?: string;
  accent?: boolean; // '+ 챌린지' 같은 행동 줄
}) {
  const c = usePalette();
  const k = useLook(); // 글자 · 모서리 · 간격(#156)
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={a11y ?? title}
      style={[
        styles.row,
        { minHeight: k.rowMin },
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
      ]}
    >
      <View style={styles.left}>
        <Text kind="body2" color={accent ? 'accent' : 'ink'} numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text kind="xs" color="inkSub" numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {typeof right === 'string' ? (
        <Text kind="sub" color="inkSub" num>
          {right}
        </Text>
      ) : (
        right
      )}
      {onPress && !accent ? (
        <Text kind="sub" color="inkSub" aria-hidden>
          ›
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 52, paddingVertical: space.s },
  left: { flex: 1, gap: 2 },
});
