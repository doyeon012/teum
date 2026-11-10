// 이번 주 하루 띠(#174, 시안 https://claude.ai/artifact/Y2SRMinK5TGMpqcvBHW3fH 의 A) — 요일 7줄, 줄마다 7–24시 가로 막대.
// 바탕(회색) = 일정·잠, 연초록 = 틈 조각, 진초록 = 채운 만큼(조각 왼쪽부터). 오른쪽 = 그날 틈(좁은 칸 표기). 오늘 줄엔 지금 시각 선.
// 전엔 세로 지도(#168)였는데 칸이 좁아 몇 시간인지 · 얼마나 채웠는지가 안 읽혔다(11-10 도연). 줄을 누르면 고른 날.
import { StyleSheet, View } from 'react-native';

import { soft } from '@/components/home-now-list';
import { Pressable, Text } from '@/components/ui';
import { minutesKo } from '@/lib/time';
import { DAY_NAMES } from '@/lib/timetable-draft';
import { hoursShort, mapHours } from '@/lib/week-view';
import { usePalette } from '@/lib/use-palette';

export type MapPiece = { weekday: number; startMin: number; endMin: number; filledMinutes: number };

const NAME_W = 40;
const TOTAL_W = 50;

export function WeekMap({
  pieces,
  days,
  filled,
  dates,
  todayIdx,
  nowMin,
  sel,
  onPick,
}: {
  pieces: MapPiece[];
  days: number[]; // 요일별 틈(분)
  filled: number[] | null; // 요일별 채운 틈(분) — 읽어 주기용
  dates: number[]; // 요일별 날짜 숫자
  todayIdx: number | null;
  nowMin: number | null;
  sel: number;
  onPick: (d: number) => void;
}) {
  const c = usePalette();
  const { from, to } = mapHours(pieces);
  const span = (to - from) * 60;
  const x = (min: number) => `${((Math.min(Math.max(min, from * 60), to * 60) - from * 60) / span) * 100}%` as const;
  const ticks: number[] = [];
  for (let h = Math.ceil((from + 1) / 3) * 3; h < to; h += 3) ticks.push(h);

  return (
    <View>
      {/* 위 시각 눈금 */}
      <View style={styles.axis} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <View style={{ width: NAME_W }} />
        <View style={styles.axisTrack}>
          {ticks.map((h) => (
            <Text key={h} kind="xs" color="inkSub" num style={[styles.tick, { left: x(h * 60) }]}>
              {h}
            </Text>
          ))}
        </View>
        <View style={{ width: TOTAL_W }} />
      </View>
      {DAY_NAMES.map((d, i) => {
        const on = sel === i;
        const past = todayIdx !== null && i < todayIdx;
        const today = i === todayIdx;
        const mine = pieces.filter((p) => p.weekday === i && p.endMin > from * 60 && p.startMin < to * 60);
        return (
          <Pressable
            key={d}
            onPress={() => onPick(i)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${today ? '오늘 ' : ''}${d}요일 ${dates[i]}일, 틈 ${minutesKo(days[i])}${
              filled?.[i] ? `, ${minutesKo(filled[i])} 채움` : ''
            }`}
            style={[styles.row, on && { backgroundColor: c.soft }, past && styles.past]}
          >
            <View style={styles.name}>
              <Text kind="strong" color={today ? 'teum' : 'ink'}>
                {d}
              </Text>
              <Text kind="xs" color="inkSub" num>
                {`${dates[i]}일`}
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: c.track }]}>
              {mine.map((p) => {
                const len = Math.max(1, p.endMin - p.startMin);
                const ratio = Math.min(1, p.filledMinutes / len);
                return (
                  <View
                    key={p.startMin}
                    style={[
                      styles.piece,
                      {
                        left: x(p.startMin),
                        right: `${100 - parseFloat(x(p.endMin))}%`,
                        backgroundColor: soft(c.teum),
                        borderColor: c.teum,
                      },
                    ]}
                  >
                    {ratio > 0 ? (
                      <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: c.teum }]} />
                    ) : null}
                  </View>
                );
              })}
              {today && nowMin !== null && nowMin >= from * 60 && nowMin <= to * 60 ? (
                <View pointerEvents="none" style={[styles.now, { left: x(nowMin), backgroundColor: c.ink }]} />
              ) : null}
            </View>
            <Text kind="xs" color="inkSub" num style={styles.total}>
              {hoursShort(days[i])}
            </Text>
          </Pressable>
        );
      })}
      {/* 범례 한 줄 */}
      <View style={styles.legend} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {(
          [
            ['일정·잠', { backgroundColor: c.track }],
            ['틈', { backgroundColor: soft(c.teum), borderWidth: 1, borderColor: c.teum }],
            ['채움', { backgroundColor: c.teum }],
            ['지금', { backgroundColor: c.ink, width: 2 }],
          ] as const
        ).map(([k, st]) => (
          <View key={k} style={styles.lg}>
            <View style={[styles.lgDot, st]} />
            <Text kind="xs" color="inkSub">
              {k}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  axis: { flexDirection: 'row', gap: 8, paddingHorizontal: 10, height: 16 },
  axisTrack: { flex: 1, position: 'relative' },
  tick: { position: 'absolute', fontSize: 10, width: 20, marginLeft: -10, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    minHeight: 44,
    borderRadius: 12,
  },
  past: { opacity: 0.55 },
  name: { width: NAME_W },
  track: { flex: 1, height: 22, borderRadius: 6, position: 'relative' },
  piece: { position: 'absolute', top: 0, bottom: 0, borderRadius: 5, borderWidth: 1, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  now: { position: 'absolute', top: -4, bottom: -4, width: 2, marginLeft: -1, borderRadius: 1 },
  total: { width: TOTAL_W, textAlign: 'right' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 10, paddingTop: 6 },
  lg: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  lgDot: { width: 10, height: 10, borderRadius: 3 },
});
