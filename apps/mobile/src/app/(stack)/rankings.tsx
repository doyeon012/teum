// 30 순위(#124 → 11-18 시안) — 채움률(채운 시간 ÷ 틈, 100%에서 멈춤). 범위: 친구 전체(지금 같은 그룹 전부, 기본) · 그룹 하나. 이번 주(메인) · 이번 달 누적.
// 머리 오른쪽 작은 '주 · 달' 전환, 그 아래 밑줄 탭(친구 전체 · 그룹 이름 — 칩 상자가 커서 바꿈, 도연 '박스가 넘 커').
// 본문은 그룹 탭 리그와 같은 카드 하나: 큰 숫자 = 내 순위('2위 / 3명') · 아래 한 줄 = 윗사람까지 몇 %p · 전원 줄(남의 줄을 누르면 응원 4개).
// 순위 없는 사람은 맨 아래 회색 '기록 없음'. 확정 전엔 '집계 중'(월요일 낮 12시 확정). 기록 시각 · 챌린지는 안 보임.
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LeagueCard } from '@/components/league';
import { Loading, Pressable, ScreenHeader, Text } from '@/components/ui';
import { ApiError, getGroups, getRankings } from '@/lib/api';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

export default function RankingsScreen() {
  const c = usePalette();
  const params = useLocalSearchParams<{ groupId?: string }>();
  const [groupId, setGroupId] = useState<string | null>(typeof params.groupId === 'string' ? params.groupId : null);
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const groups = useApi((signal) => getGroups(signal));
  const r = useApi(
    (signal) => getRankings(groupId ? { scope: 'group', groupId, period } : { scope: 'friends', period }, signal),
    [groupId, period],
  );

  if (r.error instanceof ApiError && r.error.status === 401) return <Redirect href="/" />;
  const scopes = [{ id: null as string | null, name: '친구 전체' }, ...(groups.data ?? [])];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <ScreenHeader
          title="순위"
          back={{ fallback: '/groups' }}
          right={
            <View style={[styles.toggle, { backgroundColor: c.surface }]} accessibilityRole="radiogroup">
              {(['week', 'month'] as const).map((p) => {
                const on = period === p;
                return (
                  <Pressable
                    key={p}
                    onPress={() => setPeriod(p)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    aria-checked={on}
                    accessibilityLabel={p === 'week' ? '이번 주' : '이번 달 누적'}
                    hitSlop={8}
                    style={[styles.toggleCell, on && { backgroundColor: c.track }]}
                  >
                    <Text kind="sub" color={on ? 'ink' : 'inkSub'} style={on && styles.bold}>
                      {p === 'week' ? '주' : '달'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          }
        />

        {/* 범위 밑줄 탭 — 가로로 넘기기 */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[styles.tabs, { borderBottomColor: c.line }]}
          contentContainerStyle={styles.tabsIn}
          accessibilityRole="tablist"
        >
          {scopes.map((g) => {
            const on = groupId === g.id;
            return (
              <Pressable
                key={g.id ?? 'friends'}
                onPress={() => setGroupId(g.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[styles.tab, { borderBottomColor: on ? c.ink : 'transparent' }]}
              >
                <Text kind="sub" color={on ? 'ink' : 'inkSub'} style={on && styles.bold} numberOfLines={1}>
                  {g.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {!r.data ? (
          <Loading error={r.error} onRetry={r.reload} />
        ) : (
          <>
            <LeagueCard
              data={r.data}
              title="이번 주"
              cap={period === 'month' ? '이번 달 누적' : undefined}
              all
              cheer
              onInvite={() => router.push('/groups')}
            />
            <Text kind="xs" color="inkSub" style={styles.foot}>
              {r.data.finalized ? '확정' : '집계 중 · 월요일 낮 12시 확정'}
              {r.data.me.hidden ? ' · 내 순위 숨김' : ''}
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.xl, gap: space.m },
  toggle: { flexDirection: 'row', padding: 3, borderRadius: 8 },
  toggleCell: { height: 28, paddingHorizontal: 12, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  tabs: { borderBottomWidth: StyleSheet.hairlineWidth, flexGrow: 0 },
  tabsIn: { gap: 18 },
  tab: { height: 38, justifyContent: 'center', borderBottomWidth: 2, maxWidth: 160 },
  bold: { fontWeight: '700' },
  foot: { textAlign: 'center' },
});
