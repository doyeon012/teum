// 설정 › 화면 시트(#155, 시안 v2) — 위아래로 다 뿌리지 않고: 맨 위 미리보기 카드(고르면 바로 바뀜) → 탭(색 · 테마 / 세부).
// 탭 셋: 스타일 6개(가로로 넘기는 미리보기, #156) / 틈 색 · 테마 / 세부(글자 · 모서리 · 간격 · 시간 · 빠른 기록). 전부 이 기기에만.
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Card, Chip, IconTile, Pressable, Sheet, Text } from '@/components/ui';
import { minutesKo } from '@/lib/time';
import { colors, radius, space, TEUM_COLORS } from '@/lib/theme';
import { forcedScheme, LOOK_STYLES, lookPalette, type Step } from '@/lib/look';
import { useTheme } from '@/lib/theme-context';
import { LOOK_DEFAULT, QUICK_SETS, THEME_PREFS, TIME_FMTS } from '@/lib/theme-store';
import { usePalette } from '@/lib/use-palette';

type Tab = 'sty' | 'col' | 'det';
const STEPS = (labels: [string, string, string]): [string, string][] => labels.map((l, i) => [String(i), l]);

export function LookSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const c = usePalette();
  const t = useTheme();
  const [tab, setTab] = useState<Tab>('sty');
  const reset = () => {
    t.setPref('auto');
    t.setColor('green');
    t.setTimeFmt('ko');
    t.setQuick('15');
    t.setLook(LOOK_DEFAULT);
  };
  return (
    <Sheet open={open} onClose={onClose} title="화면">
      <View style={styles.wrap}>
        {/* 미리보기 — 홈 '지금 하기 좋은 것' 한 줄 */}
        <Card style={[styles.prev, { backgroundColor: c.bg }]}>
          <View style={[styles.row, { backgroundColor: c.surface }]}>
            <IconTile icon="read" size={30} />
            <View style={styles.grow}>
              <View style={styles.head}>
                <Text kind="row">독서</Text>
                <View style={[styles.tag, { backgroundColor: `${c.teum}26` }]}>
                  <Text kind="xs" color="teum" style={styles.tagText}>
                    지금
                  </Text>
                </View>
                <Text kind="xs" color="inkSub" num style={styles.pv}>
                  {`${minutesKo(100)} / ${minutesKo(180)}`}
                </Text>
              </View>
              <View style={[styles.track, { backgroundColor: c.soft }]}>
                <View style={[styles.fill, { width: '55%', backgroundColor: c.teum }]} />
              </View>
            </View>
            <View style={[styles.plus, { backgroundColor: c.accent }]}>
              <Text kind="xs" color="onAccent" num style={styles.b}>
                {`+${t.quickValues[0]}`}
              </Text>
            </View>
          </View>
        </Card>

        <View style={[styles.seg, { backgroundColor: c.soft }]} accessibilityRole="tablist">
          {(
            [
              ['sty', '스타일'],
              ['col', '색 · 테마'],
              ['det', '세부'],
            ] as const
          ).map(([k, label]) => (
            <Pressable
              key={k}
              onPress={() => setTab(k)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === k }}
              style={[styles.segBtn, tab === k && { backgroundColor: c.surface }]}
            >
              <Text kind="row" color={tab === k ? 'ink' : 'inkSub'}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>

        {tab === 'sty' ? (
          <>
            {/* 스타일 6개 — 옆으로 넘기는 작은 미리보기(바탕 · 카드 · 틈 색 · 글자) */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scar}>
              {LOOK_STYLES.map((x) => {
                const sc = forcedScheme(x.key) ?? t.scheme;
                const p = lookPalette({ ...colors[sc], teum: c.teum }, x.key, sc);
                const on = t.look.style === x.key;
                return (
                  <Pressable
                    key={x.key}
                    onPress={() => t.setLook({ style: x.key })}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`스타일 ${x.label}, ${x.desc}`}
                    style={[styles.sty, { borderColor: on ? c.ink : c.line }]}
                  >
                    <View style={[styles.styPv, { backgroundColor: p.bg }]}>
                      <View
                        style={[
                          styles.styCard,
                          {
                            backgroundColor: p.surface,
                            borderColor: p.cardBorder === 'transparent' ? p.surface : p.cardBorder,
                            borderWidth: x.key === 'bold' ? 1.5 : 1,
                            borderRadius: x.key === 'soft' ? 9 : 5,
                          },
                        ]}
                      >
                        <View style={[styles.styBar, { backgroundColor: c.teum }]} />
                        <View style={[styles.styBar, { backgroundColor: p.ink, opacity: 0.25, width: '40%' }]} />
                      </View>
                    </View>
                    <Text kind="sub" style={styles.b}>
                      {x.label}
                    </Text>
                    <Text kind="xs" color="inkSub">
                      {x.desc}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Text kind="xs" color="inkSub" style={styles.hint}>
              옆으로 넘겨 보세요 · 종이는 늘 밝게, 밤은 늘 어둡게
            </Text>
          </>
        ) : tab === 'col' ? (
          <>
            <Line label="틈 색">
              <View style={styles.dots} accessibilityRole="radiogroup">
                {TEUM_COLORS.map((x) => (
                  <Pressable
                    key={x.key}
                    onPress={() => t.setColor(x.key)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: t.color === x.key }}
                    accessibilityLabel={`틈 색 ${x.label}`}
                    hitSlop={6}
                    style={[styles.dotRing, { borderColor: t.color === x.key ? c.ink : 'transparent' }]}
                  >
                    <View style={[styles.dot, { backgroundColor: x[t.scheme] }]} />
                  </Pressable>
                ))}
              </View>
            </Line>
            <Text kind="xs" color="inkSub" style={styles.hint}>
              채운 시간 · 진행 바 · 지금 표시에 쓰여요
            </Text>
            <Line label="테마">
              <Opts
                items={THEME_PREFS.map((x) => [x.key, x.label])}
                value={t.pref}
                onPick={(k) => t.setPref(k as typeof t.pref)}
              />
            </Line>
          </>
        ) : (
          <>
            <Line label="시간">
              <Opts
                items={TIME_FMTS.map((x) => [x.key, x.label])}
                value={t.timeFmt}
                onPick={(k) => t.setTimeFmt(k as typeof t.timeFmt)}
              />
            </Line>
            <Line label="빠른 기록">
              <Opts items={QUICK_SETS.map((x) => [x.key, x.label])} value={t.quick} onPick={t.setQuick} />
            </Line>
            <Line label="글자">
              <Opts
                items={STEPS(['작게', '보통', '크게'])}
                value={String(t.look.size)}
                onPick={(k) => t.setLook({ size: Number(k) as Step })}
              />
            </Line>
            <Line label="모서리">
              <Opts
                items={STEPS(['각지게', '보통', '둥글게'])}
                value={String(t.look.round)}
                onPick={(k) => t.setLook({ round: Number(k) as Step })}
              />
            </Line>
            <Line label="간격">
              <Opts
                items={STEPS(['촘촘', '보통', '여유'])}
                value={String(t.look.density)}
                onPick={(k) => t.setLook({ density: Number(k) as Step })}
              />
            </Line>
          </>
        )}

        <View style={styles.foot}>
          <Text kind="xs" color="inkSub" style={styles.grow}>
            누르면 바로 바뀌어요
          </Text>
          <Pressable onPress={reset} accessibilityRole="button" hitSlop={8}>
            <Text kind="xs" color="inkSub" style={styles.b}>
              기본으로
            </Text>
          </Pressable>
        </View>
      </View>
    </Sheet>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  const c = usePalette();
  return (
    <View style={[styles.line, { borderTopColor: c.line }]}>
      <Text kind="sub" color="inkSub" style={styles.lineLabel}>
        {label}
      </Text>
      {children}
    </View>
  );
}

function Opts({ items, value, onPick }: { items: [string, string][]; value: string; onPick: (k: string) => void }) {
  return (
    <View style={styles.opts} accessibilityRole="radiogroup">
      {items.map(([k, label]) => (
        <Chip key={k} label={label} on={value === k} onPress={() => onPick(k)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s },
  prev: { padding: space.s, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.m, borderRadius: radius.l },
  grow: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  tag: { borderRadius: 5, paddingHorizontal: 5 },
  tagText: { fontSize: 11, lineHeight: 16, fontWeight: '600' },
  pv: { marginLeft: 'auto' },
  track: { height: 3, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%' },
  plus: { width: 40, height: 26, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  b: { fontWeight: '700' },
  seg: { flexDirection: 'row', borderRadius: radius.l, padding: 3 },
  segBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 34, borderRadius: radius.m + 2 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 48,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: space.xs,
  },
  lineLabel: { width: 64 },
  dots: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', flex: 1 },
  dotRing: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 18, height: 18, borderRadius: 9 },
  opts: { flexDirection: 'row', gap: space.xs, flexWrap: 'wrap', flex: 1 },
  hint: { marginTop: -4 },
  foot: { flexDirection: 'row', alignItems: 'center', marginTop: space.xs },
  scar: { gap: space.s, paddingVertical: 2 },
  sty: { width: 92, borderWidth: 1.5, borderRadius: radius.l, padding: 6, gap: 2 },
  styPv: { height: 54, borderRadius: radius.m, padding: 6, marginBottom: 4 },
  styCard: { flex: 1, padding: 5, gap: 4 },
  styBar: { height: 5, borderRadius: 3, width: '70%' },
});
