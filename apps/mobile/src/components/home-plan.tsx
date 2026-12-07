// 홈의 계획 칸(#207, 12-04 시안 3) — 오늘 계획이 있으면 '지금 틈' 카드 자리에 PlanHero, 그 아래 이번 주 계획 목록.
// PlanHero: '오늘 계획 · 19:40 – 22:00' → 큰 글자 = 챌린지 이름 → 이번 주 진행 · 시작까지 → 기록 · 타이머.
// PlanList: 오늘부터 남은 계획 줄(요일 · 이름 · 시각 · 길이 또는 '함'). 줄을 누르면 그 챌린지 기록 시트.
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { isCountCh } from '@/components/home-now-list';
import { Button, Card, Pressable, Text } from '@/components/ui';
import type { Plan } from '@/lib/api';
import { progressText } from '@/lib/plans';
import type { TodayChallenge } from '@/lib/records';
import { space } from '@/lib/theme';
import { minutesKo } from '@/lib/time';
import { DAY_NAMES } from '@/lib/timetable-draft';
import { hhmm } from '@/lib/today-gaps';
import { usePalette } from '@/lib/use-palette';

export function PlanHero({
  plan,
  now,
  nowMin,
  challenge,
  timerOn,
  busy,
  onRecord,
  onTimer,
}: {
  plan: Plan;
  now: boolean; // 지금이 그 시간 안
  nowMin: number;
  challenge: TodayChallenge | undefined;
  timerOn: boolean;
  busy: boolean;
  onRecord: () => void;
  onTimer: () => void;
}) {
  const when = now ? `${minutesKo(plan.endMin - nowMin)} 남음` : `${minutesKo(plan.startMin - nowMin)} 뒤`;
  const prog = challenge
    ? progressText({ target: challenge.target, progress: challenge.progress, count: isCountCh(challenge) })
    : null;
  const canTimer = !!challenge && !isCountCh(challenge) && !timerOn;
  return (
    <Card style={styles.hero}>
      <Text kind="sub" color="teum" num style={styles.bold}>
        {`${now ? '지금 계획' : '오늘 계획'} · ${hhmm(plan.startMin)} – ${hhmm(plan.endMin)}`}
      </Text>
      <Text kind="hero" numberOfLines={1} accessibilityRole="header">
        {plan.challengeName}
      </Text>
      <Text kind="sub" color="inkSub" num>
        {prog ? `${prog} · ${when}` : when}
      </Text>
      <View style={styles.acts}>
        <Button onPress={onRecord} disabled={busy || !challenge} style={styles.act}>
          기록
        </Button>
        {canTimer ? (
          <Button kind="secondary" onPress={onTimer} disabled={busy} style={[styles.act, styles.tall]}>
            타이머
          </Button>
        ) : null}
      </View>
    </Card>
  );
}

export function PlanList({
  plans,
  todayIdx,
  onOpen,
}: {
  plans: Plan[];
  todayIdx: number;
  onOpen: (plan: Plan) => void;
}) {
  const c = usePalette();
  const rows = plans.filter((p) => p.weekday >= todayIdx).slice(0, 5);
  if (rows.length === 0) return null;
  return (
    <Card style={styles.list}>
      <View style={styles.head}>
        <Text kind="strong" style={styles.grow} accessibilityRole="header">
          이번 주 계획
        </Text>
        <Pressable onPress={() => router.navigate('/week')} accessibilityRole="button" hitSlop={13}>
          <Text kind="sub" color="inkSub">
            시간표 ›
          </Text>
        </Pressable>
      </View>
      {rows.map((p, i) => {
        const day = p.weekday === todayIdx ? '오늘' : DAY_NAMES[p.weekday];
        const len = minutesKo(p.endMin - p.startMin);
        return (
          <Pressable
            key={p.id}
            onPress={() => onOpen(p)}
            accessibilityRole="button"
            accessibilityLabel={`${p.weekday === todayIdx ? '오늘' : `${DAY_NAMES[p.weekday]}요일`} ${hhmm(p.startMin)} ${p.challengeName} ${p.done ? '함' : len}, 기록하기`}
            style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
          >
            <Text kind="sub" color="inkSub" style={styles.day}>
              {day}
            </Text>
            <View style={styles.main}>
              <Text kind="row" numberOfLines={1}>
                {p.challengeName}
              </Text>
              <Text kind="xs" color="inkSub" num>
                {`${hhmm(p.startMin)} – ${hhmm(p.endMin)}`}
              </Text>
            </View>
            <Text kind="sub" color={p.done ? 'teum' : 'inkSub'} num style={p.done && styles.bold}>
              {p.done ? '함' : len}
            </Text>
          </Pressable>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: { gap: 4, paddingTop: 20, paddingBottom: 18, paddingHorizontal: 18 },
  bold: { fontWeight: '700' },
  acts: { flexDirection: 'row', gap: space.s, marginTop: space.m },
  act: { flex: 1, alignSelf: 'auto' },
  tall: { height: 48 },
  list: { paddingVertical: space.xs, paddingHorizontal: space.l, gap: 0 },
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 52, paddingVertical: 6 },
  day: { width: 30 },
  main: { flex: 1, minWidth: 0, gap: 2 },
});
