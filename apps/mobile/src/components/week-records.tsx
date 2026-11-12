// 16 이번 주 기록(#36) — 요일 × 시각 격자(week-timeline) 대신 날짜별 목록(11-12 도연 '타임라인이 눈에 안 들어와').
// 토스 내역처럼: 날짜 머리(요일 · 날짜 + 그날 합) → 줄(시각 · 챌린지 · 양). 줄 누르면 10번 고치기.
import { StyleSheet, View } from 'react-native';

import { Pressable, Text } from '@/components/ui';
import type { RecordItem } from '@/lib/records';
import { minutesKo } from '@/lib/time';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

const DAY = ['일', '월', '화', '수', '목', '금', '토'];
const kst = (iso: string) => new Date(Date.parse(iso) + 9 * 3_600_000).toISOString();
const kstDate = (iso: string) => kst(iso).slice(0, 10);
const hm = (iso: string) => kst(iso).slice(11, 16); // 24시 '18:05' — '오후 6:05' 는 줄에서 길어서
const dayHead = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${DAY[d.getUTCDay()]}요일`;
};
const amount = (r: RecordItem) => (r.minutes === 0 && r.qty > 0 ? `${r.qty}회` : minutesKo(r.minutes));

export function WeekRecords({ records, onPick }: { records: RecordItem[]; onPick: (r: RecordItem) => void }) {
  const c = usePalette();
  if (!records.length) {
    return (
      <Text kind="sub" color="inkSub" style={styles.empty}>
        이번 주 기록 없음
      </Text>
    );
  }
  // 끝난 시각 최근 것부터(서버 순서) — 날짜별로 묶는다
  const days: { date: string; list: RecordItem[] }[] = [];
  for (const r of records) {
    const date = kstDate(r.endedAt);
    const last = days[days.length - 1];
    if (last && last.date === date) last.list.push(r);
    else days.push({ date, list: [r] });
  }
  return (
    <View style={styles.wrap}>
      {days.map((d) => {
        const sum = d.list.reduce((a, r) => a + r.minutes, 0);
        return (
          <View key={d.date}>
            <View style={styles.head}>
              <Text kind="sub" color="inkSub" style={styles.grow} accessibilityRole="header">
                {dayHead(d.date)}
              </Text>
              {sum > 0 ? (
                <Text kind="sub" color="inkSub" num>
                  {minutesKo(sum)}
                </Text>
              ) : null}
            </View>
            {d.list.map((r, i) => (
              <Pressable
                key={r.id}
                onPress={() => onPick(r)}
                accessibilityRole="button"
                accessibilityLabel={`${r.challengeName} ${hm(r.startedAt)}부터 ${hm(r.endedAt)}까지 ${amount(r)}, 고치기`}
                style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
              >
                <Text kind="sub" color="inkSub" num style={styles.time}>
                  {r.minutes > 0 ? `${hm(r.startedAt)}–${hm(r.endedAt)}` : hm(r.endedAt)}
                </Text>
                <Text kind="row" numberOfLines={1} style={styles.grow}>
                  {r.challengeName}
                </Text>
                <Text kind="row" num>
                  {amount(r)}
                </Text>
              </Pressable>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.l },
  empty: { paddingVertical: space.s },
  head: { flexDirection: 'row', alignItems: 'baseline', paddingBottom: space.xs },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 44 },
  time: { width: 96 },
});
