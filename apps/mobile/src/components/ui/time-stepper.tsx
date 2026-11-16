import { StyleSheet, View } from 'react-native';

import { Pressable } from './pressable';
import { Text } from './text';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

const DAY = 1440;
const pad = (n: number) => String(n).padStart(2, '0');

type Props = { label: string; value: number; onChange: (min: number) => void; hint?: string; minuteStep?: 5 | 10 };

// 하루 안 시각(0~1439분) 고르기. 시는 1시간, 분은 10분씩 — 24시를 넘기면 0시로 돈다.
// 휠 피커 대신 ± 버튼: 웹·앱이 같은 모양이고, 기본값을 조금 고치는 용도라 이걸로 충분(10-21 시간표 #14).
export function TimeStepper({ label, value, onChange, hint, minuteStep = 10 }: Props) {
  const c = usePalette();
  const h = Math.floor(value / 60);
  const m = value % 60;
  const step = (d: number) => onChange((((value + d) % DAY) + DAY) % DAY);
  const btn = (text: string, d: number, a11y: string) => (
    <Pressable
      onPress={() => step(d)}
      hitSlop={2}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${a11y}`}
      style={[styles.btn, { backgroundColor: c.soft }]}
    >
      <Text kind="strong" color="accent">
        {text}
      </Text>
    </Pressable>
  );

  // 라벨은 위 줄, 버튼은 아래 한 줄 — 320 폭에서도 44 버튼 4개가 들어가게
  return (
    <View style={styles.wrap}>
      <View style={styles.labelRow}>
        <Text kind="sub" color="inkSub">
          {label}
        </Text>
        {hint ? (
          <Text kind="xs" color="accent">
            {hint}
          </Text>
        ) : null}
      </View>
      <View style={styles.row}>
        <View style={styles.part} accessibilityLabel={`${label} ${h}시 ${m}분`}>
          {btn('−', -60, '1시간 앞으로')}
          <Text kind="body2" num style={styles.value}>
            {pad(h)}
          </Text>
          {btn('+', 60, '1시간 뒤로')}
        </View>
        <Text kind="body2">:</Text>
        <View style={styles.part}>
          {btn('−', -minuteStep, `${minuteStep}분 앞으로`)}
          <Text kind="body2" num style={styles.value}>
            {pad(m)}
          </Text>
          {btn('+', minuteStep, `${minuteStep}분 뒤로`)}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  labelRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  part: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  btn: { width: 44, height: 44, borderRadius: radius.s, alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 28, textAlign: 'center' },
});
