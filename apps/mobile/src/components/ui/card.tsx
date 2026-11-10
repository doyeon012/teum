import { type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { space } from '@/lib/theme';
import { useLook, usePalette } from '@/lib/use-palette';

// 흰 바탕 · 모서리 · 안쪽은 설정 › 화면 값(#156: 모서리 6/12/22 · 간격 10/14/18). 다크 · 또렷 · 미니멀은 테두리(cardBorder). tone='ok' 는 다 채운 순간 카드.
// 화면이 style 로 여백을 따로 주면 그 값이 이긴다 — 안쪽 여백을 네 변 값으로 풀어서 넘김(웹에서 padding 과 paddingVertical 이 섞이면 앞뒤가 꼬여서)
export function Card({ children, style, tone }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: 'ok' }) {
  const c = usePalette();
  const k = useLook();
  const f = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
  const side = (one: keyof ViewStyle, axis: keyof ViewStyle) => (f[one] ?? f[axis] ?? f.padding ?? k.pad) as number;
  const {
    padding: _p,
    paddingVertical: _v,
    paddingHorizontal: _h,
    paddingTop: _t,
    paddingBottom: _b,
    paddingLeft: _l,
    paddingRight: _r,
    ...rest
  } = f;
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: c.surface,
          borderColor: tone === 'ok' ? c.ok : c.cardBorder,
          borderRadius: k.radiusCard,
          borderWidth: k.border,
          paddingTop: side('paddingTop', 'paddingVertical'),
          paddingBottom: side('paddingBottom', 'paddingVertical'),
          paddingLeft: side('paddingLeft', 'paddingHorizontal'),
          paddingRight: side('paddingRight', 'paddingHorizontal'),
        },
        rest,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s } });
