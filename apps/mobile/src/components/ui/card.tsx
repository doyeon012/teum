import { type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 흰 바탕 · 20 · 안쪽 16. 다크에서만 1px 테두리(cardBorder). tone='ok' 는 다 채운 순간 카드.
export function Card({ children, style, tone }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: 'ok' }) {
  const c = usePalette();
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: tone === 'ok' ? c.ok : c.cardBorder }, style]}>{children}</View>
  );
}

const styles = StyleSheet.create({ card: { borderRadius: radius.l, padding: space.l, gap: space.s, borderWidth: 1 } });
