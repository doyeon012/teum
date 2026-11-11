// 1번 로그인 위 소개(#165 첫인상 · 시안 https://claude.ai/artifact/F5VRyTAyZv7DARBNt9KrLB 의 A2) — 세 걸음을 세로 선으로 잇고,
// 걸음마다 들어가서 실제로 볼 화면 조각(시간표 · 하루 띠 · 기록 줄)을 작게. 제목은 한 줄만(큰 문장은 과하다 — 11-11 도연).
// 숫자는 예시라고 밝힌다(로그인 전이라 그 사람의 틈은 아직 모름).
import { StyleSheet, View } from 'react-native';

import { soft } from '@/components/home-now-list';
import { Text } from '@/components/ui';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

const H0 = 7 * 60;
const H1 = 24 * 60;
const pct = (m: number) => `${((m - H0) / (H1 - H0)) * 100}%` as const;
// 예시 · 직장인 평일 08–09 · 18–19 · 19:30–22(월은 30분 채움), 토 08–13 · 18–23:30
const STRIP: { d: string; gaps: [number, number][]; fill?: [number, number]; total: string }[] = [
  {
    d: '월',
    gaps: [
      [480, 540],
      [1080, 1140],
      [1170, 1320],
    ],
    fill: [1080, 1110],
    total: '4h30m',
  },
  {
    d: '토',
    gaps: [
      [480, 780],
      [1080, 1410],
    ],
    total: '10h30m',
  },
];

export function LoginIntro() {
  const c = usePalette();
  return (
    <View style={styles.wrap}>
      <View style={styles.brand}>
        <View style={[styles.logo, { backgroundColor: c.teum }]}>
          <View style={[styles.logoBar, { backgroundColor: c.bg }]} />
        </View>
        <Text kind="strong">틈</Text>
      </View>
      <Text kind="title" style={styles.lead}>
        비는 시간에 하고 싶은 걸
      </Text>

      <Step n={1} title="시간표를 한 번 넣어요" sub="근무 · 수업 · 잠. 5분이면 돼요">
        <View style={styles.grid} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[0, 1, 2, 3, 4, 5, 6].map((d) => (
            <View key={d} style={[styles.gcol, { backgroundColor: c.soft }]}>
              {d < 5 ? <View style={[styles.gwork, { backgroundColor: c.inkSub }]} /> : null}
            </View>
          ))}
        </View>
      </Step>

      <Step n={2} title="이번 주 틈이 보여요" sub="요일마다 비는 시간 · 예시 직장인 한 주 37시간">
        <View style={styles.strip} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {STRIP.map((r) => (
            <View key={r.d} style={styles.srow}>
              <Text kind="xs" style={styles.sday}>
                {r.d}
              </Text>
              <View style={[styles.track, { backgroundColor: c.track }]}>
                {r.gaps.map(([s, e]) => (
                  <View
                    key={s}
                    style={[
                      styles.piece,
                      {
                        left: pct(s),
                        width: `${((e - s) / (H1 - H0)) * 100}%`,
                        backgroundColor: soft(c.teum),
                        borderColor: c.teum,
                      },
                    ]}
                  />
                ))}
                {r.fill ? (
                  <View
                    style={[
                      styles.piece,
                      styles.fill,
                      {
                        left: pct(r.fill[0]),
                        width: `${((r.fill[1] - r.fill[0]) / (H1 - H0)) * 100}%`,
                        backgroundColor: c.teum,
                      },
                    ]}
                  />
                ) : null}
              </View>
              <Text kind="xs" color="inkSub" num numberOfLines={1} style={styles.stot}>
                {r.total}
              </Text>
            </View>
          ))}
        </View>
      </Step>

      <Step n={3} title="틈에 채워요" sub="목표를 정하고 +15분으로 기록" last>
        <View style={styles.rec} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text kind="row" style={styles.grow}>
            독서
          </Text>
          <Text kind="xs" color="inkSub" num>
            15분 / 3시간
          </Text>
          <View style={[styles.plus, { backgroundColor: c.accent }]}>
            <Text kind="xs" color="onAccent" style={styles.bold}>
              +15분
            </Text>
          </View>
        </View>
      </Step>
    </View>
  );
}

function Step({
  n,
  title,
  sub,
  last,
  children,
}: {
  n: number;
  title: string;
  sub: string;
  last?: boolean;
  children: React.ReactNode;
}) {
  const c = usePalette();
  return (
    <View style={styles.step}>
      <View style={styles.rail}>
        <View style={[styles.dot, { backgroundColor: c.accent }]}>
          <Text kind="xs" color="onAccent" num style={styles.bold}>
            {n}
          </Text>
        </View>
        {last ? null : <View style={[styles.line, { backgroundColor: c.line }]} />}
      </View>
      <View style={[styles.body, last && styles.lastBody]}>
        <Text kind="strong">{title}</Text>
        <Text kind="xs" color="inkSub">
          {sub}
        </Text>
        <View style={[styles.mini, { backgroundColor: c.surface }]}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.m },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  logo: { width: 26, height: 26, borderRadius: 8, justifyContent: 'center', paddingHorizontal: 6 },
  logoBar: { height: 4, borderRadius: 2 },
  lead: { marginBottom: space.xs },
  step: { flexDirection: 'row', gap: space.m },
  rail: { alignItems: 'center', width: 26 },
  dot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  line: { flex: 1, width: 2, marginVertical: 4 },
  body: { flex: 1, gap: 4, paddingBottom: space.m },
  lastBody: { paddingBottom: 0 },
  mini: { borderRadius: radius.m, padding: 10, marginTop: 4 },
  grid: { flexDirection: 'row', gap: 3, height: 46 },
  gcol: { flex: 1, borderRadius: 3, overflow: 'hidden' },
  gwork: { position: 'absolute', left: 0, right: 0, top: '22%', height: '42%', opacity: 0.45 }, // 시간표 고정 일정 색(회색)
  strip: { gap: 6 },
  srow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sday: { width: 16, fontWeight: '600' },
  track: { flex: 1, height: 14, borderRadius: 4, position: 'relative' },
  piece: { position: 'absolute', top: 0, bottom: 0, borderRadius: 3, borderWidth: 1 },
  fill: { borderWidth: 0 },
  stot: { width: 52, textAlign: 'right' },
  rec: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  grow: { flex: 1 },
  plus: { borderRadius: 12, paddingHorizontal: 9, height: 24, justifyContent: 'center' },
  bold: { fontWeight: '700' },
});
