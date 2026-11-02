// 16 이번 주 타임라인(#36) — 보기만(계획은 '얼마나'로). 요일 7칸 × 시간, 빈 틈은 옅게, 채운 기록은 진하게, 나머지(잠·고정)는 바탕.
// 기록 칸을 누르면 10번 기록 고치기. 계산은 서버(틈 구간 weeks/gap.ts, 기록 GET /records), 여기선 놓기만.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable, Text } from '@/components/ui';
import type { GapPiece } from '@/lib/api';
import type { RecordItem } from '@/lib/records';
import { space } from '@/lib/theme';
import { clockKo, minutesKo } from '@/lib/time';
import { DAY_NAMES } from '@/lib/timetable-draft';
import { usePalette } from '@/lib/use-palette';
import { hourRange, recordSegs, todayCol } from '@/lib/week-timeline';

const HOUR_PX = 28;
const AXIS = 28;

export function WeekTimeline({
  weekStart,
  pieces,
  records,
  offsetMs,
  onPick,
}: {
  weekStart: string;
  pieces: GapPiece[];
  records: RecordItem[];
  offsetMs: number;
  onPick: (r: RecordItem) => void;
}) {
  const c = usePalette();
  const [now] = useState(() => Date.now());
  const segs = recordSegs(records, weekStart);
  const { from, to } = hourRange([...pieces.map((p) => ({ day: p.weekday, start: p.startMin, end: p.endMin })), ...segs]);
  const today = todayCol(weekStart, now, offsetMs);
  const top = (min: number) => (min / 60 - from) * HOUR_PX;
  const height = (to - from) * HOUR_PX;

  return (
    <View>
      <View style={styles.headRow}>
        <View style={{ width: AXIS }} />
        {DAY_NAMES.map((d, i) => (
          <Text key={d} kind="xs" color={i === today ? 'accent' : 'inkSub'} style={styles.headCell}>
            {d}
          </Text>
        ))}
      </View>
      <View style={[styles.body, { height }]}>
        <View style={{ width: AXIS }}>
          {Array.from({ length: to - from }, (_, i) => (
            <Text key={i} kind="xs" color="inkSub" num style={[styles.hour, { top: i * HOUR_PX - 6 }]}>
              {from + i}
            </Text>
          ))}
        </View>
        {DAY_NAMES.map((d, day) => (
          <View
            key={d}
            style={[styles.col, { borderColor: c.line, backgroundColor: day === today ? c.surface : 'transparent' }]}
          >
            {pieces
              .filter((p) => p.weekday === day)
              .map((p) => (
                <View
                  key={`g${p.startMin}`}
                  style={[styles.gap, { top: top(p.startMin), height: (p.endMin - p.startMin) * (HOUR_PX / 60), backgroundColor: c.soft }]}
                />
              ))}
            {segs
              .filter((s) => s.day === day)
              .map((s) => (
                <Pressable
                  key={`${s.rec.id}-${s.start}`}
                  onPress={() => onPick(s.rec)}
                  accessibilityRole="button"
                  accessibilityLabel={`${DAY_NAMES[day]} ${s.rec.challengeName} ${clockKo(s.rec.startedAt)}부터 ${minutesKo(s.rec.minutes)}, 고치기`}
                  style={[
                    styles.rec,
                    { top: top(s.start), height: Math.max(4, (s.end - s.start) * (HOUR_PX / 60)), backgroundColor: c.accent },
                  ]}
                >
                  {(s.end - s.start) * (HOUR_PX / 60) >= 14 && !s.cont ? (
                    <Text kind="xs" color="onAccent" numberOfLines={1}>
                      {s.rec.challengeName}
                    </Text>
                  ) : null}
                </Pressable>
              ))}
          </View>
        ))}
      </View>
      <View style={styles.legend}>
        <View style={[styles.swatch, { backgroundColor: c.soft }]} />
        <Text kind="xs" color="inkSub">
          빈 틈
        </Text>
        <View style={[styles.swatch, { backgroundColor: c.accent }]} />
        <Text kind="xs" color="inkSub">
          채운 기록 · 누르면 고치기
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', marginBottom: space.xs },
  headCell: { flex: 1, textAlign: 'center' },
  body: { flexDirection: 'row' },
  hour: { position: 'absolute', right: 4 },
  col: { flex: 1, borderLeftWidth: StyleSheet.hairlineWidth, position: 'relative' },
  gap: { position: 'absolute', left: 1, right: 1, borderRadius: 3 },
  rec: { position: 'absolute', left: 2, right: 2, borderRadius: 3, paddingHorizontal: 1, overflow: 'hidden' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.s },
  swatch: { width: 12, height: 12, borderRadius: 3 },
});
