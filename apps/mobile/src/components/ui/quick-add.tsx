import { StyleSheet, View } from 'react-native';

import { Pressable } from './pressable';
import { Text } from './text';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

export type QuickAddOption = { label: string; value: number };

// 저장 행동 칩: 누르면 바로 기록 (3초 기록). 옅은 강조 바탕 · 모서리 12 — 선택 Chip 과 다른 모양. 넘치면 2×2.
export function QuickAdd({
  options,
  onPick,
  disabled,
}: {
  options: QuickAddOption[];
  onPick: (v: number) => void;
  disabled?: boolean;
}) {
  const c = usePalette();
  return (
    <View style={styles.row}>
      {options.map((o) => (
        <Pressable
          key={o.label}
          onPress={() => onPick(o.value)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${o.label} 기록`}
          style={[styles.item, { backgroundColor: c.soft, opacity: disabled ? 0.5 : 1 }]}
        >
          <Text kind="strong" color="accent">
            {o.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  item: {
    flexGrow: 1,
    flexBasis: 64,
    minHeight: 40,
    borderRadius: radius.m,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
