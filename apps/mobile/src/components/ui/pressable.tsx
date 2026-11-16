import { type ReactNode, useState } from 'react';
import {
  Platform,
  Pressable as RNPressable,
  type PressableProps,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { EASE_OUT_CSS } from '@/lib/motion';
import { motion } from '@/lib/theme';

type Props = Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children: ReactNode };

const AnimatedPressable = Animated.createAnimatedComponent(RNPressable);

// 누르는 것 전부의 바탕: 눌림 = scale .97. 손가락 대자마자 100ms 로 줄고 떼면 160ms 로 돌아온다(11-13 — 전엔 한 프레임에 툭 바뀜).
// 줄인 움직임 설정이면 바로 바뀜.
// 웹은 hitSlop 을 무시해서(11-16 검수 — 36 버튼 · 26 버튼이 그대로 작았음) 같은 만큼 밖으로 나온 투명 칸을 안에 깐다. 보이는 크기는 그대로.
export function Pressable({ style, children, onPressIn, onPressOut, ...rest }: Props) {
  const h = rest.hitSlop;
  const slop =
    Platform.OS !== 'web' || h == null
      ? null
      : typeof h === 'number'
        ? { top: -h, bottom: -h, left: -h, right: -h }
        : { top: -(h.top ?? 0), bottom: -(h.bottom ?? 0), left: -(h.left ?? 0), right: -(h.right ?? 0) };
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
      {slop ? <View style={[hit, slop]} /> : null}
      {children}
    </AnimatedPressable>
  );
}

const hit = { position: 'absolute' } as const;
