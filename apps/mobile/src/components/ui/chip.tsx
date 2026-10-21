import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { Pressable } from './pressable';
import { Text } from './text';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 선택·토글 칩 (나는?, 챌린지 세그먼트). 저장 행동은 QuickAdd — 모양을 다르게 (UI방향 10-21).
export function Chip({
  label,
  on,
  onPress,
  disabled,
  style,
}: {
  label: string;
  on?: boolean;
  onPress?: () => void;
  disabled?: boolean; // 켜진 채 잠금(시간표 '이미 있음' 요일) — 흐리게, 눌러도 안 바뀜
  style?: StyleProp<ViewStyle>; // 줄 맞춤(요일 7칸)만. 색·크기는 바꾸지 않는다
}) {
  const c = usePalette();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!on, disabled: !!disabled }}
      style={[
        styles.chip,
        { backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.track },
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text kind="strong" color={on ? 'onAccent' : 'ink'} style={styles.label}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    minHeight: 44,
    justifyContent: 'center',
  },
  label: { fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
