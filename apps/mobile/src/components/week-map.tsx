// 이번 주 한 주 지도(#168, 시안 v4) — 시간표와 같은 모양(요일 × 시각)에 틈 조각만 초록. 채운 만큼 아래부터 진하게.
// 위에 떠 있던 막대 7개 · '내일' 가로 띠 대신. 요일 머리 = 요일 · 날짜(오늘 검은 동그라미, 지난 날 흐림) · 그날 틈. 칸이나 머리를 누르면 고른 날.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { soft } from '@/components/home-now-list';
import { Pressable, Text } from '@/components/ui';
import { minutesKo } from '@/lib/time';
import { DAY_NAMES } from '@/lib/timetable-draft';
import { hoursShort, mapHours } from '@/lib/week-view';
import { usePalette } from '@/lib/use-palette';

export type MapPiece = { weekday: number; startMin: number; endMin: number; filledMinutes: number };

const GUTTER = 24;

export function WeekMap({
  pieces,
  days,
  dates,
  todayIdx,
  nowMin,
  sel,
  onPick,
  height,
}: {
  pieces: MapPiece[];
  days: number[]; // 요일별 틈(분)
  dates: number[]; // 요일별 날짜 숫자
  todayIdx: number | null;
  nowMin: number | null;
  sel: number;
  onPick: (d: number) => void;
  height: number; // 지도 몸통 높이(머리 빼고)
}) {
  const c = usePalette();
  const [w, setW] = useState(0);
  const { from, to } = mapHours(pieces);
  const ppm = height / ((to - from) * 60); // 분당 px
  const colW = w > 0 ? (w - GUTTER) / 7 : 0;
  const yOf = (min: number) => (Math.max(min, from * 60) - from * 60) * ppm;
  const ticks: number[] = [];
  for (let h = Math.ceil(from / 3) * 3; h <= to; h += 3) ticks.push(h);

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {/* 요일 머리 */}
      <View style={[styles.head, { borderBottomColor: c.line }]}>
        <View style={{ width: GUTTER }} />
        {DAY_NAMES.map((d, i) => {
          const on = sel === i;
          const past = todayIdx !== null && i < todayIdx;
          const today = i === todayIdx;
          return (
            <Pressable
              key={d}
              onPress={() => onPick(i)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${d}요일 ${dates[i]}일, 틈 ${minutesKo(days[i])}`}
              style={[styles.day, on && { backgroundColor: soft(c.teum) }]}
            >
              <Text kind="xs" color={on ? 'teum' : 'inkSub'} style={styles.bold}>
                {d}
              </Text>
              <View style={[styles.date, today && { backgroundColor: c.accent }]}>
                <Text
                  kind="sub"
                  num
                  color={today ? 'onAccent' : past ? 'inkSub' : 'ink'}
                  style={today || !past ? styles.heavy : undefined}
                >
                  {dates[i]}
                </Text>
              </View>
              <Text kind="xs" color="inkSub" num style={styles.tiny}>
                {hoursShort(days[i])}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* 몸통 */}
      <View style={[styles.body, { height }]}>
        <View style={{ width: GUTTER }} importantForAccessibility="no-hide-descendants">
          {ticks.map((h) => (
            <Text key={h} kind="xs" color="inkSub" num style={[styles.tick, { top: (h - from) * 60 * ppm - 7 }]}>
              {h === 24 ? '0' : h}
            </Text>
          ))}
        </View>
        {colW
          ? DAY_NAMES.map((d, i) => {
              const past = todayIdx !== null && i < todayIdx;
              return (
                <Pressable
                  key={d}
                  onPress={() => onPick(i)}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  tabIndex={-1}
                  style={[
                    styles.col,
                    { width: colW, borderLeftColor: c.line, opacity: past ? 0.5 : 1 },
                    sel === i && { backgroundColor: soft(c.teum).replace(/26$/, '12') },
                  ]}
                >
                  {pieces
                    .filter((p) => p.weekday === i && p.endMin > from * 60)
                    .map((p) => {
                      const top = yOf(p.startMin);
                      const h = Math.max(yOf(Math.min(p.endMin, to * 60)) - top - 2, 3);
                      const ratio = Math.min(1, p.filledMinutes / Math.max(1, p.endMin - p.startMin));
                      return (
                        <View
                          key={p.startMin}
                          style={[
                            styles.piece,
                            { top: top + 1, height: h, backgroundColor: soft(c.teum), borderColor: c.teum },
                          ]}
                        >
                          {ratio > 0 ? (
                            <View style={[styles.fill, { height: `${ratio * 100}%`, backgroundColor: c.teum }]} />
                          ) : null}
                        </View>
                      );
                    })}
                </Pressable>
              );
            })
          : null}
        {/* 지금 시각 선(오늘 칸) */}
        {colW &&
        todayIdx !== null &&
        todayIdx >= 0 &&
        todayIdx <= 6 &&
        nowMin !== null &&
        nowMin >= from * 60 &&
        nowMin <= to * 60 ? (
          <View
            pointerEvents="none"
            style={[
              styles.now,
              { left: GUTTER + todayIdx * colW, width: colW, top: yOf(nowMin), backgroundColor: c.ink },
            ]}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  day: { flex: 1, alignItems: 'center', gap: 1, paddingVertical: 4, borderRadius: 10, minHeight: 44 },
  date: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
  heavy: { fontWeight: '700' },
  tiny: { fontSize: 10, lineHeight: 13 },
  body: { flexDirection: 'row', position: 'relative' },
  tick: { position: 'absolute', right: 5, fontSize: 10 },
  col: { height: '100%', borderLeftWidth: StyleSheet.hairlineWidth, position: 'relative' },
  piece: { position: 'absolute', left: 3, right: 3, borderRadius: 6, overflow: 'hidden', borderWidth: 1 },
  fill: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  now: { position: 'absolute', height: 2, borderRadius: 1 },
});
