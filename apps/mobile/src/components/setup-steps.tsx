import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 처음 설정 두 칸(#165 첫인상) — 생활 유형 → 시간표. 처음 들어온 사람만(설정에서 고칠 땐 안 보임).
const STEPS = ['생활 유형', '시간표'];

export function SetupSteps({ step }: { step: number }) {
  const c = usePalette();
  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityLabel={`처음 설정 ${STEPS.length}단계 중 ${step + 1}단계, ${STEPS[step]}`}
    >
      <View style={styles.bars}>
        {STEPS.map((s, i) => (
          <View key={s} style={[styles.bar, { backgroundColor: i <= step ? c.ink : c.track }]} />
        ))}
      </View>
      <Text kind="xs" color="inkSub" num>
        {`${step + 1}/${STEPS.length} · ${STEPS[step]}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  bars: { flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 4, borderRadius: 2 },
});
