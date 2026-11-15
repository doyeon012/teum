import { type ReactNode, useState } from 'react';
import { Pressable as RNPressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { EASE_OUT_CSS } from '@/lib/motion';
import { motion } from '@/lib/theme';

type Props = Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children: ReactNode };

const AnimatedPressable = Animated.createAnimatedComponent(RNPressable);

// 누르는 것 전부의 바탕: 눌림 = scale .97. 손가락 대자마자 100ms 로 줄고 떼면 160ms 로 돌아온다(11-13 — 전엔 한 프레임에 툭 바뀜).
// 줄인 움직임 설정이면 바로 바뀜.
export function Pressable({ style, children, onPressIn, onPressOut, ...rest }: Props) {
  const reduced = useReducedMotion();
  const [down, setDown] = useState(false);
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        setDown(true);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setDown(false);
        onPressOut?.(e);
      }}
      style={[
        style,
        {
          transform: [{ scale: down && !rest.disabled ? motion.pressScale : 1 }],
          transitionProperty: 'transform',
          transitionDuration: reduced ? 0 : down ? 100 : 160,
          transitionTimingFunction: EASE_OUT_CSS,
        },
      ]}
    >
      {children}
    </AnimatedPressable>
  );
}
