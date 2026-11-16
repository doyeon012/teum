// 홈 '지금 하기 좋은 것'(#147, 시안 v2) — 카드 하나에 4줄. 위 '지금 틈' 카드보다 작게(이름 14 · 바 3 · +15 알약 26, 누르는 영역은 44).
// 줄 = 이름 · 그룹 이름(같은 이름 둘일 때만, #163) · '지금' 태그(지금 조각 묶음 = whenHint) · 한/목표 · 얇은 바 · +15분(횟수면 +1회). 줄을 누르면 그 챌린지 기록 시트(+30 · 타이머 · 시각 넣어 기록 · 이번 주 기록, 11-12 아래 기록 바 대신).
// 고르는 규칙은 lib/home-picks.ts. 다 채우면 빈 칸 대신 한 줄.
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Card, IconTile, Pressable, Text } from '@/components/ui';
import { iconFor } from '@/lib/challenge-icon';
import { useFillMotion } from '@/lib/motion';
import { minutesKo } from '@/lib/time';
import { bundleKo } from '@/lib/today-gaps';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';
import type { TodayChallenge } from '@/lib/records';

export const isCountCh = (ch: Pick<TodayChallenge, 'measure' | 'isHabit'>) => ch.measure !== 'time' || ch.isHabit;

export function HomeNowList({
  picks,
  nowBundle,
  top,
  head,
  quick = 15,
  busy,
  onAdd,
  onOpen,
}: {
  picks: TodayChallenge[];
  nowBundle: string | null;
  top?: ReactNode; // 쉬어가는 주 한 줄
  head?: ReactNode; // 카드 안 머리(제목 · 전체 ›, 11-12 시안 A)
  quick?: number; // 빠른 기록 단위(#155)
  busy: boolean;
  onAdd: (ch: TodayChallenge) => void;
  onOpen: (ch: TodayChallenge) => void;
}) {
  const c = usePalette();
  const fill = useFillMotion();
  // 그룹 이름은 같은 이름 챌린지가 둘 이상일 때만(구분용, #163). '횟수' 태그는 뺌 — 오른쪽 '2회 / 5회' · '+1회'로 보임(11-12 도연 '그룹 이름이야 횟수야?')
  // 진한 버튼은 하나만(11-16 검수 — 검정 넷이 나란히라 어디를 누를지 흐렸음): 지금 틈에 맞는 첫 줄, 없으면 맨 위
  const lead = Math.max(
    0,
    picks.findIndex((p) => (p.whenHint ?? null) !== null && p.whenHint === nowBundle),
  );
  const dup = new Set(picks.map((p) => p.name).filter((n, i, a) => a.indexOf(n) !== i));
  return (
    <Card style={styles.card}>
      {head}
      {top}
      {picks.length === 0 ? (
        <Text kind="sub" color="inkSub" style={styles.empty}>
          이번 주 목표 완료
        </Text>
      ) : (
        picks.map((ch, i) => {
          const count = isCountCh(ch);
          const fmt = (n: number) => (count ? `${n}회` : minutesKo(n));
          const ratio = ch.target ? Math.min(1, ch.progress / ch.target) : 0;
          const hint = ch.whenHint ?? null;
          const now = hint !== null && hint === nowBundle;
          const plus = count ? '+1회' : `+${quick}분`;
          return (
            <View
              key={ch.id}
              style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
            >
              <IconTile icon={iconFor(ch.name)} size={30} />
              <Pressable
                onPress={() => onOpen(ch)}
                hitSlop={{ top: 13, bottom: 13 }}
                accessibilityRole="button"
                accessibilityLabel={`${ch.name} ${ch.target ? `${fmt(ch.progress)} / ${fmt(ch.target)}` : fmt(ch.progress)}, 기록하기`}
                style={styles.main}
              >
                <View style={styles.head}>
                  <Text kind="row" numberOfLines={1} style={styles.name}>
                    {ch.name}
                  </Text>
                  {ch.groupName && dup.has(ch.name) ? (
                    <Text kind="xs" color="inkSub" numberOfLines={1} style={styles.name}>
                      {ch.groupName}
                    </Text>
                  ) : null}
                  {hint && bundleKo(hint) ? (
                    <View style={[styles.tag, { backgroundColor: now ? soft(c.teum) : c.soft }]}>
                      <Text kind="xs" color={now ? 'teum' : 'inkSub'} style={styles.tagText}>
                        {now ? '지금' : bundleKo(hint)}
                      </Text>
                    </View>
                  ) : null}
                  <Text kind="xs" color="inkSub" num style={styles.pv}>
                    {ch.target ? `${fmt(ch.progress)} / ${fmt(ch.target)}` : fmt(ch.progress)}
                  </Text>
                </View>
                {ch.target ? (
                  <View style={[styles.track, { backgroundColor: c.soft }]}>
                    <Animated.View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: c.teum }, fill]} />
                  </View>
                ) : null}
              </Pressable>
              <Pressable
                onPress={() => onAdd(ch)}
                disabled={busy}
                hitSlop={{ top: 9, bottom: 9, left: 2, right: 2 }}
                accessibilityRole="button"
                accessibilityLabel={`${ch.name} ${count ? '1회' : `${quick}분`} 기록`}
                style={[styles.plus, { backgroundColor: i === lead ? c.accent : c.soft, opacity: busy ? 0.5 : 1 }]}
              >
                <Text kind="xs" color={i === lead ? 'onAccent' : 'ink'} style={styles.plusText} num>
                  {plus}
                </Text>
              </Pressable>
            </View>
          );
        })
      )}
    </Card>
  );
}

// 강조색 옅게(배경용) — 팔레트 값은 #RRGGBB
export const soft = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}26` : hex);

const styles = StyleSheet.create({
  card: { paddingVertical: space.xs, paddingHorizontal: space.l, gap: 0 },
  empty: { paddingVertical: space.m },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: 7 },
  main: { flex: 1, minWidth: 0, gap: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  name: { flexShrink: 1 },
  tag: { borderRadius: 5, paddingHorizontal: 5 },
  tagText: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  pv: { marginLeft: 'auto' },
  track: { height: 3, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2 },
  plus: {
    minWidth: 48,
    height: 26,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusText: { fontWeight: '700' },
});
