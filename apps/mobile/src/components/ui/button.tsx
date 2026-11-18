import { ActivityIndicator, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { Pressable } from './pressable';
import { Text } from './text';
import { radius, space } from '@/lib/theme';
import { useLook, usePalette } from '@/lib/use-palette';

type Props = {
  kind?: 'primary' | 'secondary' | 'text';
  onPress?: () => void;
  disabled?: boolean;
  busy?: boolean;
  children: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  small?: boolean; // 한 단계 작게(챌린지 고치기 저장 · 끝내기, 11-12 도연 '글자가 좀 크다')
  tiny?: boolean; // 줄 · 머리 오른쪽 작은 버튼(높이 32, 누르는 영역은 hitSlop 으로 44 — 11-18 도연 '폰에서 버튼이 너무 커')
};

// 주 56 / 보조 48 / 텍스트 44. 비활성 = line 바탕 + inkSub 글자. 빨강 없음.
export function Button({
  kind = 'primary',
  onPress,
  disabled,
  busy,
  children,
  style,
  accessibilityLabel,
  small,
  tiny,
}: Props) {
  const c = usePalette();
  const k = useLook(); // 글자 · 모서리 · 간격(#156)
  const off = disabled || busy;
  const bg = kind === 'primary' ? c.accent : kind === 'secondary' ? c.soft : 'transparent';
  const fg = kind === 'primary' ? 'onAccent' : kind === 'secondary' ? 'accent' : 'inkSub';
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      hitSlop={tiny ? 6 : 2}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: off, busy }}
      style={[
        styles.base,
        styles[kind],
        small && kind !== 'text' && styles.small,
        tiny && styles.tiny,
        { backgroundColor: disabled ? c.line : bg, borderRadius: k.radiusCtl },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={c[fg]} />
      ) : (
        <Text
          kind={tiny ? 'sub' : small ? (kind === 'text' ? 'sub' : 'strong') : kind === 'primary' ? 'body2' : 'strong'}
          color={disabled ? 'inkSub' : fg}
          style={(kind === 'primary' || tiny) && styles.primaryText}
        >
          {children}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.m, paddingHorizontal: space.xl - 4 },
  primary: { height: 48, alignSelf: 'stretch' },
  secondary: { height: 42 },
  text: { height: 40, paddingHorizontal: space.m },
  small: { height: 44 },
  tiny: { height: 32, paddingHorizontal: space.m, alignSelf: 'auto' },
  primaryText: { fontWeight: '700' },
});
