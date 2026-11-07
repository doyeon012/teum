// 홈 '오늘 기록'(#131) — 오늘 남긴 기록을 새것부터. 기록하면 여기 바로 쌓여 보이고, 누르면 10번 고치기 시트.
// 이번 주 기록(GET /records?week=current)에서 KST 오늘 것만 고른다 — 서버 새 API 없음.
import { StyleSheet, View } from 'react-native';

import { Card, Pressable, Text } from '@/components/ui';
import { getRecords, type RecordItem } from '@/lib/records';
import { clockKo, minutesKo } from '@/lib/time';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

const kstDate = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3_600_000).toISOString().slice(0, 10);

export function TodayRecords({
  date,
  reloadKey,
  onPick,
}: {
  date: string;
  reloadKey: unknown;
  onPick: (r: RecordItem) => void;
}) {
  const c = usePalette();
  const list = useApi((signal) => getRecords('current', undefined, signal), [reloadKey]);
  const today = (list.data?.records ?? [])
    .filter((r) => kstDate(r.endedAt) === date)
    .sort((a, b) => b.endedAt.localeCompare(a.endedAt));
  const total = today.reduce((s, r) => s + (r.minutes ?? 0), 0);
  return (
    <Card>
      <View style={styles.head}>
        <Text kind="sub" color="inkSub" style={styles.grow}>
          오늘 기록
        </Text>
        {total > 0 ? (
          <Text kind="sub" color="accent" num>
            {minutesKo(total)}
          </Text>
        ) : null}
      </View>
      {list.data && today.length === 0 ? (
        <Text kind="sub" color="inkSub">
          아직 없어요
        </Text>
      ) : null}
      {today.slice(0, 6).map((r, i) => (
        <Pressable
          key={r.id}
          onPress={() => onPick(r)}
          accessibilityRole="button"
          accessibilityLabel={`${clockKo(r.endedAt)} ${r.challengeName} 기록 고치기`}
          style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
        >
          <Text kind="sub" color="inkSub" num numberOfLines={1} style={styles.time}>
            {clockKo(r.endedAt)}
          </Text>
          <Text kind="strong" numberOfLines={1} style={styles.grow}>
            {r.challengeName}
          </Text>
          <Text kind="sub" num>
            {r.minutes > 0 ? minutesKo(r.minutes) : `${r.qty}회`}
          </Text>
        </Pressable>
      ))}
      {today.length > 6 ? (
        <Text kind="xs" color="inkSub">
          외 {today.length - 6}개
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 40 },
  time: { minWidth: 64 },
});
