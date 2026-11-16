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
  small,
}: {
  label: string;
  on?: boolean;
  onPress?: () => void;
  disabled?: boolean; // 켜진 채 잠금(시간표 '이미 있음' 요일) — 흐리게, 눌러도 안 바뀜
  fixed?: boolean; // 켜진 채 고정(고치는 요일) — 흐리지 않게, 스크린 리더엔 못 바꿈으로
  style?: StyleProp<ViewStyle>; // 줄 맞춤(요일 7칸)만. 색·크기는 바꾸지 않는다
  accessibilityLabel?: string; // 글자만으로 뜻이 모자랄 때('월' → '월요일')
  small?: boolean; // 한 단계 작게(챌린지 '자세히' 칸, 11-12) — 누르는 영역은 hitSlop 으로 44
}) {
  const c = usePalette();
  const k = useLook(); // 글자 · 모서리 · 간격(#156)
  return (
    <Pressable
      onPress={onPress}
      hitSlop={small ? 8 : 6}
      disabled={disabled || fixed}
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: !!on, disabled: !!(disabled || fixed) }}
      aria-checked={!!on} // 웹은 accessibilityState.checked 를 안 내보낸다(11-16 QA — 켜진 칩이 스크린 리더에 안 읽힘)
      style={[
        styles.chip,
        small && styles.small,
        { backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.track, borderRadius: k.radiusCtl },
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text kind={small ? 'sub' : 'strong'} color={on ? 'onAccent' : 'ink'} style={styles.label}>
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
  small: { minHeight: 30, paddingHorizontal: 10, paddingVertical: 4 },
  label: { fontWeight: '500' },
  disabled: { opacity: 0.5 },
});
