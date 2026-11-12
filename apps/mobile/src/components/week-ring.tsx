// 이번 주 카드 부품(#165). 머리는 ui/Hero(홈 지금 틈과 같은 모양, 11-12 큰 링 뺌).
// 요일 동그라미 7개(조금이라도 채운 날 체크) → 누르면 그날 판(채운 시간 / 틈 + 조각 막대). 세 칸(Trio)은 챌린지 요약이 씀.
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Pressable, Text } from '@/components/ui';
import { minutesKo } from '@/lib/time';
import { DAY_NAMES } from '@/lib/timetable-draft';
import { spanShort } from '@/lib/home-picks';
import { hoursShort } from '@/lib/week-view';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

export type MapPiece = { weekday: number; startMin: number; endMin: number; filledMinutes: number };

// 요일 동그라미 7개 — 조금이라도 채운 날 초록 체크(+ 그날 채운 시간), 오늘 검은 테두리, 고른 날 바깥 테두리
export function DayDots({
  gap,
  filled,
  dates,
  todayIdx,
  sel,
  onPick,
}: {
  gap: number[];
  filled: number[] | null;
  dates: number[];
  todayIdx: number | null;
  sel: number | null;
  onPick: (d: number) => void;
}) {
  const c = usePalette();
  return (
    <View style={styles.dots}>
      {DAY_NAMES.map((d, i) => {
        const f = filled?.[i] ?? 0;
        const today = i === todayIdx;
        const on = sel === i;
        return (
          <Pressable
            key={d}
            onPress={() => onPick(i)}
            accessibilityRole="button"
            accessibilityState={{ expanded: on }}
            accessibilityLabel={`${today ? '오늘 ' : ''}${d}요일 ${dates[i]}일, 틈 ${minutesKo(gap[i])}${
              f ? `, ${minutesKo(f)} 채움` : ''
            }`}
            style={styles.dotCol}
          >
            <View style={[styles.dotRing, { borderColor: on ? c.ink : 'transparent' }]}>
              <View
                style={[
                  styles.dot,
                  f
                    ? { backgroundColor: c.teum }
                    : today
                      ? { borderWidth: 2, borderColor: c.ink }
                      : { backgroundColor: c.soft },
                ]}
              >
                {f ? (
                  <Svg width={14} height={14} viewBox="0 0 14 14">
                    <Path
                      d="M3 7.4l2.6 2.6L11 4.6"
                      fill="none"
                      stroke={c.onAccent}
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                ) : null}
              </View>
            </View>
            <Text kind="xs" color={today || on ? 'ink' : 'inkSub'} style={styles.bold}>
              {today ? '오늘' : d}
            </Text>
            <Text kind="xs" color="teum" num style={[styles.bold, styles.fillText]}>
              {f ? hoursShort(f) : ' '}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// 고른 날 판(11-12 도연 '하루 전체를 볼 필요가? 홈 오늘이랑 뭐가 달라') — 그날 결과만: 채운 시간 / 틈 한 줄 +
// 홈 지금 틈 카드와 같은 조각 막대(틈 조각만 길이대로 이어 붙임, 채운 만큼 강조색). 고정 일정 · 시각 목록은 없음.
export function DayPanel({ title, gap, day }: { title: string; gap: number; day: MapPiece[] }) {
  const c = usePalette();
  const filled = day.reduce((a, p) => a + p.filledMinutes, 0);
  return (
    <View
      style={[styles.panel, { backgroundColor: c.soft }]}
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={`${title}, 틈 ${minutesKo(gap)} 중 ${minutesKo(filled)} 채움`}
    >
      <View style={styles.panelHead}>
        <Text kind="strong" style={styles.grow}>
          {title}
        </Text>
        <Text kind="sub" color="inkSub" num>
          <Text kind="sub" color={filled ? 'teum' : 'ink'} num style={styles.bold}>
            {minutesKo(filled)}
          </Text>
          {` / 틈 ${minutesKo(gap)}`}
        </Text>
      </View>
      {day.length === 0 ? (
        <Text kind="sub" color="inkSub">
          30분 넘는 틈 없음
        </Text>
      ) : (
        <View style={styles.seg}>
          {day.map((p) => {
            const len = Math.max(1, p.endMin - p.startMin);
            return (
              <View key={p.startMin} style={[styles.hs, { flex: len }]}>
                <View style={[styles.hb, { backgroundColor: c.surface }]}>
                  {p.filledMinutes > 0 ? (
                    <View
                      style={[
                        styles.fill,
                        { width: `${Math.min(1, p.filledMinutes / len) * 100}%`, backgroundColor: c.teum },
                      ]}
                    />
                  ) : null}
                </View>
                <Text kind="xs" color="inkSub" numberOfLines={1} num>
                  {spanShort(p.startMin, p.endMin)}
                </Text>
              </View>
            );
          })}
        </View>
      )}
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
  bold: { fontWeight: '700' },
  grow: { flex: 1 },
  dots: { flexDirection: 'row', justifyContent: 'space-between' },
  dotCol: { flex: 1, alignItems: 'center', gap: 4, minHeight: 44 }, // 320 폭에서도 7칸이 카드 안에
  dotRing: { borderWidth: 2, borderRadius: 20, padding: 2 },
  dot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  fillText: { fontSize: 11, lineHeight: 13 },
  panel: { borderRadius: radius.l, paddingHorizontal: 14, paddingVertical: 12, gap: space.xs },
  panelHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  seg: { flexDirection: 'row', gap: space.xs },
  hs: { minWidth: 0, gap: 6 },
  hb: { height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  trio: { flexDirection: 'row', borderRadius: radius.l, paddingVertical: 12 },
  trioCell: { flex: 1, alignItems: 'center', gap: 2 },
});
