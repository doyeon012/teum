import { type ReactNode } from 'react';
import { Pressable as RNPressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { motion } from '@/lib/theme';

type Props = Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children: ReactNode };

// 누르는 것 전부의 바탕: 눌림 = scale .97 (UI방향 모션 규칙). Reanimated 로 바꾸는 건 앱 빌드 단계(animate-expo).
export function Pressable({ style, children, ...rest }: Props) {
  return (
    <RNPressable
      {...rest}
      style={({ pressed }) => [style, pressed && !rest.disabled && { transform: [{ scale: motion.pressScale }] }]}
    >
      {children}
    </RNPressable>
  );
}
