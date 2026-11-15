import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useFillMotion } from '@/lib/motion';
import { radius } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 시작 전(track) / 채우는 중(accent) / 다 채움(ok). 100% 에서 멈춤. 덜 채움에 다른 색 없음. 값이 바뀌면 400ms 동안 차오름(11-13).
export function ProgressBar({ ratio, width }: { ratio: number; width?: number }) {
  const c = usePalette();
  const fill = useFillMotion();
  const r = Math.max(0, Math.min(1, ratio));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(r * 100) }}
      style={[styles.track, { backgroundColor: c.track }, width !== undefined && { width }]}
    >
      <Animated.View style={[styles.fill, { width: `${r * 100}%`, backgroundColor: r >= 1 ? c.ok : c.teum }, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden', alignSelf: 'stretch' },
  fill: { height: '100%', borderRadius: radius.pill },
});
