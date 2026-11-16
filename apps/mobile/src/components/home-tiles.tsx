// 홈 작은 카드 두 칸(11-12 도연 시안 A — 애플 피트니스 '요약' 구성 https://claude.ai/artifact/5W8es4MDkwxCknbwmsaq4q).
// 지금 틈 카드 아래 [이번 주] [친구 리그] 나란히. 같은 틀: 제목 + › · 큰 숫자(20) · 회색 한 줄 · 아래 작은 그림. 누르면 그 탭.
// 친구 리그를 못 보여 주면(그룹 없음 · 혼자 · 쉬는 주) 그 칸은 연속 주.
import { StyleSheet, View } from 'react-native';

import { Card, Pressable, Text } from '@/components/ui';
import { type Ranking } from '@/lib/api';
import { nextTarget, nobodyFilled, ratePct } from '@/lib/ranking';
import { minutesKo } from '@/lib/time';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

function Tile({
  title,
  big,
  bigTail,
  teum,
  sub,
  label,
  onPress,
  children,
  glow,
}: {
  glow?: boolean; // 잠깐 강조(친구 앞지름) — 바탕만 옅은 강조색으로, 0.2초 전환
  title: string;
  big: string;
  bigTail?: string;
  teum?: boolean;
  sub: string;
  label: string;
  onPress?: () => void; // 없으면 누르지 못하는 칸(› 없음)
  children?: React.ReactNode;
}) {
  const c = usePalette();
  const card = (
    <Card style={[styles.tile, glow ? { backgroundColor: `${c.teum}26` } : null]}>
      <View style={styles.head}>
        <Text kind="strong" style={styles.grow} numberOfLines={1}>
          {title}
        </Text>
        {onPress ? (
          <Text kind="sub" color="inkSub" aria-hidden>
            ›
          </Text>
        ) : null}
      </View>
      <Text kind="title2" color={teum ? 'teum' : 'ink'} num numberOfLines={1} style={styles.big}>
        {big}
        {bigTail ? (
          <Text kind="sub" color="inkSub" num>
            {bigTail}
          </Text>
        ) : null}
      </Text>
      <Text kind="xs" color="inkSub" num numberOfLines={1}>
        {sub}
      </Text>
      <View style={styles.pic}>{children}</View>
    </Card>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.tileWrap}>
      {card}
    </Pressable>
  ) : (
    <View accessible accessibilityLabel={label} style={styles.tileWrap}>
      {card}
    </View>
  );
}

// 이번 주 — 채운 시간 합 · 틈 중 · 요일 막대 7개(높이 = 그날 채운 양, 오늘까지 진하게)
export function WeekTile({
  filled,
  gapMinutes,
  todayIdx,
  onPress,
}: {
  filled: number[];
  gapMinutes: number;
  todayIdx: number | null;
  onPress: () => void;
}) {
  const c = usePalette();
  const sum = filled.reduce((a, b) => a + b, 0);
  const max = Math.max(...filled, 1);
  return (
    <Tile
      title="이번 주"
      big={minutesKo(sum)}
      sub={`틈 ${minutesKo(gapMinutes)} 중`}
      label={`이번 주 ${minutesKo(sum)} 채움, 틈 ${minutesKo(gapMinutes)} 중`}
      onPress={onPress}
    >
      <View style={styles.bars}>
        {filled.map((f, i) => (
          <View
            key={i}
            style={[
              styles.barCell,
              {
                height: `${f ? Math.max(18, (f / max) * 100) : 14}%`,
                backgroundColor: f ? c.teum : c.soft,
                opacity: todayIdx !== null && i > todayIdx ? 0.5 : 1,
              },
            ]}
          />
        ))}
      </View>
    </Tile>
  );
}

// 친구 리그 — 'n위 / N명' · 앞 사람까지 %p · 게이지
export function LeagueTile({
  data,
  passed,
  onPress,
}: {
  data: Ranking;
  passed?: string | null; // 방금 앞지른 친구(5초) — 아랫줄이 '○○ 앞지름'으로 바뀌고 칸이 강조
  onPress: () => void;
}) {
  const c = usePalette();
  const next = nextTarget(data.items, data.me);
  const nobody = nobodyFilled(data.items);
  const me = data.me;
  const ranked = !nobody && me.rank !== null;
  const sub =
    passed !== null && passed !== undefined
      ? `${passed ? `${passed} ` : ''}앞지름`
      : next
        ? `${next.rank}위까지 ${next.gapPt}%p`
        : ranked && me.rank === 1
          ? `내 채움 ${ratePct(me.rate)}`
          : nobody
            ? '모두 1% 미만'
            : `내 채움 ${ratePct(me.rate)}`;
  return (
    <Tile
      title="친구 리그"
      big={ranked ? `${me.rank}위` : ratePct(me.rate)}
      bigTail={` / ${data.total}명`}
      teum
      glow={passed !== null && passed !== undefined}
      sub={sub}
      label={`친구 리그 ${ranked ? `${me.rank}위` : ratePct(me.rate)}, ${data.total}명 중, ${sub}`}
      onPress={onPress}
    >
      <View style={[styles.gauge, { backgroundColor: c.soft }]}>
        <View style={[styles.gaugeFill, { width: `${(next ? next.ratio : 1) * 100}%`, backgroundColor: c.teum }]} />
      </View>
    </Tile>
  );
}

// 연속 — 리그를 못 보여 줄 때 그 칸(N주 연속 · 점 N개, 최대 6). 누르지 못함 — 들어가면 이번 주와 같은 화면이라(11-16 도연)
export function StreakTile({ weeks }: { weeks: number }) {
  const c = usePalette();
  return (
    <Tile title="연속" big={`${weeks}주`} teum={weeks > 0} sub="기록한 주" label={`연속 ${weeks}주`}>
      <View style={styles.streak}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={[styles.sDot, { backgroundColor: i < weeks ? c.teum : c.soft }]} />
        ))}
      </View>
    </Tile>
  );
}

const styles = StyleSheet.create({
  tileWrap: { flex: 1, minWidth: 0 },
  tile: { paddingVertical: space.m, paddingHorizontal: space.m + 2, gap: 2, flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  grow: { flex: 1, minWidth: 0 },
  big: { fontSize: 20, lineHeight: 25, fontWeight: '800' },
  pic: { height: 34, justifyContent: 'flex-end', marginTop: space.s },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: '100%' },
  barCell: { flex: 1, borderRadius: 3 },
  gauge: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  gaugeFill: { height: '100%', borderRadius: radius.pill },
  streak: { flexDirection: 'row', gap: 5 },
  sDot: { width: 12, height: 12, borderRadius: 6 },
});
