// 8 내 챌린지 — 챌린지 탭(#139, 11-08: 챌린지가 늘어도 이번 주 탭이 길어지지 않게 다시 자기 탭). 내용은 components/week-challenges.tsx.
// 혼자든 그룹이든 '내 목표'는 여기, 남들 진행은 그룹 탭.
import { Redirect, useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card, ProgressBar, Text } from '@/components/ui';
import { WeekChallenges } from '@/components/week-challenges';
import { ApiError, getChallenges } from '@/lib/api';
import { space } from '@/lib/theme';
import { minutesKo } from '@/lib/time';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

export default function ChallengesScreen() {
  const c = usePalette();
  const week = useApi((signal) => getChallenges('current', signal));
  const focused = useRef(false);
  const { reload } = week;
  useFocusEffect(
    useCallback(() => {
      if (focused.current) reload();
      focused.current = true;
    }, [reload]),
  );
  if (week.error instanceof ApiError && week.error.status === 401) return <Redirect href="/" />;
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <Text kind="title">챌린지</Text>
        {/* 이번 주 틈 중 챌린지로 정한 시간 — 넘쳐도 막지 않고 알려만 줌 */}
        {week.data && week.data.gapMinutes !== null ? (
          <Card>
            <Text kind="sub" color="inkSub">
              이번 주 틈 중 정한 시간
            </Text>
            <Text kind="title" num>
              {minutesKo(week.data.usedMinutes)}
              <Text kind="sub" color="inkSub" num>
                {` / ${minutesKo(week.data.gapMinutes)}`}
              </Text>
            </Text>
            <ProgressBar ratio={week.data.gapMinutes ? week.data.usedMinutes / week.data.gapMinutes : 0} />
            <Text kind="xs" color="inkSub" num>
              {week.data.usedMinutes > week.data.gapMinutes
                ? `틈보다 ${minutesKo(week.data.usedMinutes - week.data.gapMinutes)} 많아요 · 줄을 눌러 줄일 수 있어요`
                : `안 정한 틈 ${minutesKo(week.data.gapMinutes - week.data.usedMinutes)}`}
            </Text>
          </Card>
        ) : null}
        <WeekChallenges week={week} full />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.xl, gap: space.l },
});
