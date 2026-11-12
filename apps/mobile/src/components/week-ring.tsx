// 이번 주 카드(#165 시안 R3 https://claude.ai/artifact/Fd8KqMojMAga4KXni2aCqc — 토스 만보기 구성).
// 한눈에 볼 것 = 이번 주 얼마나 채웠나(11-12 도연). 일곱 줄 하루 띠(#174)는 '눈에 안 들어온다'로 뺐고,
// 몇 시에 비는지는 요일을 누르면 그날 하루 띠 한 줄로(처음엔 닫힘).
// 큰 링(채운 / 이번 주 틈) → 요일 동그라미 7개(조금이라도 채운 날 체크) → 고른 날 판 → 세 칸 → 기록 타임라인 버튼.
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { soft } from '@/components/home-now-list';
import { Pressable, Text } from '@/components/ui';
import { minutesKo } from '@/lib/time';
import { DAY_NAMES } from '@/lib/timetable-draft';
import { gapState, hhmm } from '@/lib/today-gaps';
import { hoursShort, mapHours } from '@/lib/week-view';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

export type MapPiece = { weekday: number; startMin: number; endMin: number; filledMinutes: number };

// 큰 링 — 가운데 채운 시간(0분이면 이번 주 틈 총량). small = 고른 날 판이 열렸을 때
export function WeekRing({
  ratio,
  big,
  caption,
  small,
}: {
  ratio: number;
  big: string;
  caption: string;
  small: boolean;
}) {
  const c = usePalette();
  const size = small ? 132 : 168;
  const sw = small ? 12 : 14;
  const r = (size - sw) / 2;
  const len = 2 * Math.PI * r;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${big} ${caption}`}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}
      style={[styles.ring, { width: size, height: size }]}
    >
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={c.track} strokeWidth={sw} />
        {ratio > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={c.teum}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeDasharray={`${len} ${len}`}
            strokeDashoffset={len * (1 - Math.min(1, Math.max(ratio, 0.02)))}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      <Text kind={small ? 'title2' : 'display'} num style={styles.center}>
        {big}
      </Text>
      <Text kind="xs" color="inkSub" num style={styles.center}>
        {caption}
      </Text>
    </View>
  );
}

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

// 고른 날 판 — 하루 띠 한 줄(축은 한 주 조각 범위) + 조각 줄 '시각 | 길이 · 채움'
export function DayPanel({
  title,
  total,
  day,
  all,
  today,
  nowMin,
}: {
  title: string;
  total: string;
  day: MapPiece[]; // 그날 조각(시각 순)
  all: MapPiece[]; // 축 범위용
  today: boolean;
  nowMin: number | null;
}) {
  const c = usePalette();
  const { from, to } = mapHours(all);
  const span = (to - from) * 60;
  const x = (min: number) => ((Math.min(Math.max(min, from * 60), to * 60) - from * 60) / span) * 100;
  const marks = [from, 12, 18, to].filter((h, i, a) => (i === 0 || h > a[0]) && (i === a.length - 1 || h < to));
  return (
    <View style={[styles.panel, { backgroundColor: c.soft }]} accessibilityLiveRegion="polite">
      <View style={styles.panelHead}>
        <Text kind="strong" style={styles.grow}>
          {title}
        </Text>
        <Text kind="xs" color="inkSub" num>
          {total}
        </Text>
      </View>
      {day.length === 0 ? (
        <Text kind="sub" color="inkSub">
          30분 넘는 틈이 없어요
        </Text>
      ) : (
        <>
          <View style={[styles.band, { backgroundColor: c.surface }]} accessibilityElementsHidden>
            {day.map((p) => {
              const len = Math.max(1, p.endMin - p.startMin);
              return (
                <View
                  key={p.startMin}
                  style={[
                    styles.piece,
                    { left: `${x(p.startMin)}%`, right: `${100 - x(p.endMin)}%`, backgroundColor: soft(c.teum) },
                  ]}
                >
                  {p.filledMinutes > 0 ? (
                    <View
                      style={[
                        styles.fill,
                        { width: `${Math.min(1, p.filledMinutes / len) * 100}%`, backgroundColor: c.teum },
                      ]}
                    />
                  ) : null}
                </View>
              );
            })}
            {today && nowMin !== null && nowMin >= from * 60 && nowMin <= to * 60 ? (
              <View style={[styles.now, { left: `${x(nowMin)}%`, backgroundColor: c.ink }]} />
            ) : null}
          </View>
          <View style={styles.marks} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {marks.map((h, i) => (
              <Text
                key={h}
                kind="xs"
                color="inkSub"
                num
                style={[
                  styles.mark,
                  i === 0
                    ? { left: 0, textAlign: 'left' }
                    : i === marks.length - 1
                      ? { right: 0, textAlign: 'right' }
                      : { left: `${x(h * 60)}%`, marginLeft: -15, textAlign: 'center' },
                ]}
              >
                {`${h}시`}
              </Text>
            ))}
          </View>
          {day.map((p) => {
            const st = today && nowMin !== null ? gapState(p, nowMin) : null;
            return (
              <View key={p.startMin} style={[styles.pRow, st === 'past' && !p.filledMinutes ? styles.dim : null]}>
                <Text kind="strong" num style={styles.grow}>
                  {`${st === 'now' ? '지금 · ' : ''}${hhmm(p.startMin)} – ${hhmm(p.endMin)}`}
                </Text>
                {p.filledMinutes > 0 ? (
                  <Text kind="sub" color="teum" num style={styles.bold}>
                    {`${minutesKo(p.filledMinutes)} 채움 · `}
                  </Text>
                ) : null}
                <Text kind="sub" color="inkSub" num>
                  {minutesKo(p.endMin - p.startMin)}
                </Text>
              </View>
            );
          })}
        </>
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

export function WeekCardHead({ title, sub, right }: { title: string; sub: string; right?: ReactNode }) {
  return (
    <View style={styles.head}>
      <Text kind="title2" style={styles.center}>
        {title}
      </Text>
      <Text kind="xs" color="inkSub" style={styles.center}>
        {sub}
      </Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  center: { textAlign: 'center' },
  head: { alignItems: 'center', gap: 2 },
  bold: { fontWeight: '700' },
  grow: { flex: 1 },
  dim: { opacity: 0.5 },
  dots: { flexDirection: 'row', justifyContent: 'space-between' },
  dotCol: { flex: 1, alignItems: 'center', gap: 4, minHeight: 44 }, // 320 폭에서도 7칸이 카드 안에
  dotRing: { borderWidth: 2, borderRadius: 20, padding: 2 },
  dot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  fillText: { fontSize: 11, lineHeight: 13 },
  panel: { borderRadius: radius.l, paddingHorizontal: 14, paddingVertical: 12, gap: space.xs },
  panelHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  band: { height: 18, borderRadius: 9, position: 'relative', marginTop: 4 },
  piece: { position: 'absolute', top: 0, bottom: 0, borderRadius: 9, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  now: { position: 'absolute', top: -4, bottom: -4, width: 2, marginLeft: -1, borderRadius: 1 },
  marks: { height: 16, position: 'relative' },
  mark: { position: 'absolute', width: 30, fontSize: 10.5 },
  pRow: { flexDirection: 'row', alignItems: 'baseline', paddingTop: 6 },
  trio: { flexDirection: 'row', borderRadius: radius.l, paddingVertical: 12 },
  trioCell: { flex: 1, alignItems: 'center', gap: 2 },
});
