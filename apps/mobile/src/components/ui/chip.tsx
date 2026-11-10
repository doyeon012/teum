import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { Pressable } from './pressable';
import { Text } from './text';
import { radius, space } from '@/lib/theme';
import { useLook, usePalette } from '@/lib/use-palette';

// 선택·토글 칩 (나는?, 챌린지 세그먼트). 저장 행동은 QuickAdd — 모양을 다르게 (UI방향 10-21).
export function Chip({
  label,
  on,
  onPress,
  disabled,
  fixed,
  style,
  accessibilityLabel,
}: {
  label: string;
  on?: boolean;
  onPress?: () => void;
  disabled?: boolean; // 켜진 채 잠금(시간표 '이미 있음' 요일) — 흐리게, 눌러도 안 바뀜
  fixed?: boolean; // 켜진 채 고정(고치는 요일) — 흐리지 않게, 스크린 리더엔 못 바꿈으로
  style?: StyleProp<ViewStyle>; // 줄 맞춤(요일 7칸)만. 색·크기는 바꾸지 않는다
  accessibilityLabel?: string; // 글자만으로 뜻이 모자랄 때('월' → '월요일')
}) {
  const c = usePalette();
  const k = useLook(); // 글자 · 모서리 · 간격(#156)
  return (
    <Pressable
      onPress={onPress}
      hitSlop={5}
      disabled={disabled || fixed}
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: !!on, disabled: !!(disabled || fixed) }}
      style={[
        styles.chip,
        { backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.track, borderRadius: k.radiusCtl },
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
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: 6,
    minHeight: 34,
    justifyContent: 'center',
  },
  label: { fontWeight: '500' },
  disabled: { opacity: 0.5 },
});
