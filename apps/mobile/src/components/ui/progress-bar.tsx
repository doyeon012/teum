import { StyleSheet, View } from 'react-native';

import { radius } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 시작 전(track) / 채우는 중(accent) / 다 채움(ok). 100% 에서 멈춤. 덜 채움에 다른 색 없음.
export function ProgressBar({ ratio, width }: { ratio: number; width?: number }) {
  const c = usePalette();
  const r = Math.max(0, Math.min(1, ratio));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(r * 100) }}
      style={[styles.track, { backgroundColor: c.track }, width !== undefined && { width }]}
    >
      <View style={[styles.fill, { width: `${r * 100}%`, backgroundColor: r >= 1 ? c.ok : c.accent }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden', alignSelf: 'stretch' },
  fill: { height: '100%', borderRadius: radius.pill },
});
