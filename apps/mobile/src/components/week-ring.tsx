// 세 칸(Trio) — 챌린지 요약이 씀. 한 주 시간표는 시간표 탭의 week-table.tsx(11-18).
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { radius } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 세 칸 수치 — 이름(작게) 위 · 값(굵게) 아래, 칸 사이 가는 선
export function Trio({ items }: { items: [string, string][] }) {
  const c = usePalette();
  return (
    <View style={[styles.trio, { backgroundColor: c.soft }]}>
      {items.map(([k, v], i) => (
        <View
          key={k}
          accessible
          accessibilityLabel={`${k} ${v}`}
          style={[styles.trioCell, i > 0 ? { borderLeftWidth: 1, borderLeftColor: c.line } : null]}
        >
          <Text kind="xs" color="inkSub">
            {k}
          </Text>
          <Text kind="title2" num>
            {v}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  trio: { flexDirection: 'row', borderRadius: radius.l, paddingVertical: 12 },
  trioCell: { flex: 1, alignItems: 'center', gap: 2 },
});
