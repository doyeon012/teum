// 이번 주 카드 부품(#165). 머리는 ui/Hero(홈 지금 틈과 같은 모양, 11-12 큰 링 뺌).
// 한 주 시간표(WeekGrid — 요일 7칸 × 시각, 11-12 '하나씩 누르지 말고 다 보이게'). 세 칸(Trio)은 챌린지 요약이 씀.
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { minutesKo } from '@/lib/time';
import { DAY_NAMES } from '@/lib/timetable-draft';
import { hoursShort, mapHours } from '@/lib/week-view';
import { radius } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

export type MapPiece = { weekday: number; startMin: number; endMin: number; filledMinutes: number };

// 한 주 시간표(11-12 도연 '하나씩 누르지 말고 시간표처럼 다 보이게') — 요일 7칸 × 시각, 틈 조각만 옅은 포인트색 블록,
// 채운 만큼 위에서부터 진하게. 지금 시각 가는 선(오늘 칸), 지난 날 흐림. 색은 배경 · 글자 · 포인트 셋(11-12).
const HOUR_H = 15; // 한 시간 높이
export function WeekGrid({
  pieces,
  dates,
  todayIdx,
  nowMin,
  dayFilled,
}: {
  pieces: MapPiece[];
  dates: number[];
  todayIdx: number | null;
  nowMin: number | null;
  dayFilled: number[] | null;
}) {
  const c = usePalette();
  const { from, to } = mapHours(pieces);
  const H = (to - from) * HOUR_H;
  const y = (m: number) => ((Math.min(Math.max(m, from * 60), to * 60) - from * 60) / 60) * HOUR_H;
  const ticks: number[] = [];
  for (let h = Math.ceil(from / 3) * 3; h < to; h += 3) if (h > from) ticks.push(h);
  return (
    <View
      accessible
      accessibilityLabel={DAY_NAMES.map(
        (d, i) => `${d}요일 ${dayFilled?.[i] ? `${minutesKo(dayFilled[i])} 채움` : '기록 없음'}`,
      ).join(', ')}
    >
      {/* 요일 머리: 요일 · 날짜(오늘은 글자색 동그라미) · 그날 채운 양 */}
      <View style={styles.gHead}>
        <View style={styles.gAxis} />
        {DAY_NAMES.map((d, i) => {
          const today = i === todayIdx;
          return (
            <View key={d} style={styles.gCol}>
              <Text kind="xs" color={today ? 'ink' : 'inkSub'} style={styles.bold}>
                {d}
              </Text>
              <View style={[styles.gDate, today && { backgroundColor: c.ink }]}>
                <Text kind="xs" num color={today ? 'onAccent' : 'inkSub'} style={styles.bold}>
                  {dates[i]}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
      <View style={[styles.gBody, { height: H }]}>
        {/* 시각 눈금(3시간마다) */}
        <View style={styles.gAxis}>
          {ticks.map((h) => (
            <Text key={h} kind="xs" color="inkSub" num style={[styles.gTick, { top: y(h * 60) - 7 }]}>
              {h}
            </Text>
          ))}
        </View>
        {DAY_NAMES.map((d, i) => {
          const past = todayIdx !== null && i < todayIdx;
          return (
            <View key={d} style={[styles.gCol, styles.gLane, { backgroundColor: c.soft }, past && styles.dim]}>
              {ticks.map((h) => (
                <View key={h} style={[styles.gLine, { top: y(h * 60), backgroundColor: c.line }]} />
              ))}
              {pieces
                .filter((p) => p.weekday === i)
                .map((p) => {
                  const len = Math.max(1, p.endMin - p.startMin);
                  const top = y(p.startMin);
                  const h = Math.max(3, y(p.endMin) - top);
                  return (
                    <View key={p.startMin} style={[styles.gPiece, { top, height: h, backgroundColor: `${c.teum}40` }]}>
                      {p.filledMinutes > 0 ? (
                        <View
                          style={[
                            styles.gFill,
                            { height: `${Math.min(1, p.filledMinutes / len) * 100}%`, backgroundColor: c.teum },
                          ]}
                        />
                      ) : null}
                    </View>
                  );
                })}
              {i === todayIdx && nowMin !== null && nowMin > from * 60 && nowMin < to * 60 ? (
                <View style={[styles.gNow, { top: y(nowMin), backgroundColor: c.ink }]} />
              ) : null}
            </View>
          );
        })}
      </View>
      {/* 요일 밑 그날 채운 양 */}
      <View style={styles.gFoot}>
        <View style={styles.gAxis} />
        {DAY_NAMES.map((d, i) => (
          <Text key={d} kind="xs" num color="teum" style={[styles.gCol, styles.gSum]} numberOfLines={1}>
            {dayFilled?.[i] ? hoursShort(dayFilled[i]) : ' '}
          </Text>
        ))}
      </View>
    </View>
  );
}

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
  dim: { opacity: 0.55 },
  gHead: { flexDirection: 'row', alignItems: 'center', paddingBottom: 6 },
  gAxis: { width: 18 },
  gCol: { flex: 1, alignItems: 'center', gap: 3, minWidth: 0 },
  gDate: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  gBody: { flexDirection: 'row', gap: 3 },
  gLane: { borderRadius: 6, position: 'relative', overflow: 'hidden' },
  gTick: { position: 'absolute', left: 0, fontSize: 10, lineHeight: 14 },
  gLine: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  gPiece: { position: 'absolute', left: 2, right: 2, borderRadius: 4, overflow: 'hidden' },
  gFill: { position: 'absolute', left: 0, right: 0, top: 0 },
  gNow: { position: 'absolute', left: 0, right: 0, height: 2, marginTop: -1 },
  gFoot: { flexDirection: 'row', paddingTop: 6 },
  gSum: { textAlign: 'center', fontSize: 11, fontWeight: '700' },
  bold: { fontWeight: '700' }, // 320 폭에서도 7칸이 카드 안에
  trio: { flexDirection: 'row', borderRadius: radius.l, paddingVertical: 12 },
  trioCell: { flex: 1, alignItems: 'center', gap: 2 },
});
