// 30 순위(#124) — 채움률(채운 시간 ÷ 틈, 100%에서 멈춤). 범위: 친구(지금 같은 그룹 전부, 기본) · 그룹 하나. 이번 주(메인) · 이번 달 누적.
// 위: 내 자리(몇 위 · % · 채운 시간/틈) — 숨겨도 나에게는 보임. 아래: 닉네임·%만, 같은 %면 같은 순위. 줄을 누르면 응원 4개(사람에게).
// 확정 전엔 '집계 중'(월요일 낮 12시 확정). 쉬는 주면 '쉬어가는 중', 나뿐이면 초대 안내. 기록 시각·챌린지는 안 보임.
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CheerRow } from '@/components/group-section';
import { Card, Chip, ListRow, Loading, Pressable, Section, Text } from '@/components/ui';
import { ApiError, getGroups, getRankings } from '@/lib/api';
import { ratePct } from '@/lib/ranking';
import { space } from '@/lib/theme';
import { minutesKo } from '@/lib/time';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

export default function RankingsScreen() {
  const c = usePalette();
  const params = useLocalSearchParams<{ groupId?: string }>();
  const [groupId, setGroupId] = useState<string | null>(typeof params.groupId === 'string' ? params.groupId : null);
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [open, setOpen] = useState<string | null>(null);
  const groups = useApi((signal) => getGroups(signal));
  const r = useApi(
    (signal) => getRankings(groupId ? { scope: 'group', groupId, period } : { scope: 'friends', period }, signal),
    [groupId, period],
  );

  if (r.error instanceof ApiError && r.error.status === 401) return <Redirect href="/" />;
  const list = groups.data ?? [];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <View>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/groups'))}
            accessibilityRole="button"
            accessibilityLabel="뒤로"
            hitSlop={12}
            style={styles.back}
          >
            <Text kind="sub" color="accent">
              ‹ 뒤로
            </Text>
          </Pressable>
          <Text kind="title">순위</Text>
          <Text kind="sub" color="inkSub">
            시간이 많은 사람보다 자기 틈을 잘 채운 사람이 1등
          </Text>
        </View>

        <View style={styles.filters}>
          <View style={styles.chips}>
            <Chip label="친구" on={groupId === null} onPress={() => setGroupId(null)} />
            {list.map((g) => (
              <Chip key={g.id} label={g.name} on={groupId === g.id} onPress={() => setGroupId(g.id)} />
            ))}
          </View>
          <View style={styles.chips}>
            <Chip label="이번 주" on={period === 'week'} onPress={() => setPeriod('week')} />
            <Chip label="이번 달 누적" on={period === 'month'} onPress={() => setPeriod('month')} />
          </View>
        </View>

        {!r.data ? (
          <Loading error={r.error} onRetry={r.reload} />
        ) : (
          <>
            {/* 내 자리 */}
            <Card>
              {r.data.me.resting ? (
                <Text kind="strong">쉬어가는 중 · 이번 주는 순위에서 빠져요</Text>
              ) : r.data.me.rank === null ? (
                <Text kind="sub" color="inkSub">
                  이번 {period === 'week' ? '주' : '달'} 틈이 아직 없어요
                </Text>
              ) : (
                <View style={styles.me}>
                  <View style={styles.grow}>
                    <Text kind="sub" color="inkSub">
                      내 순위
                    </Text>
                    <Text kind="title2" num>
                      {r.data.me.rank}위
                    </Text>
                  </View>
                  <Text kind="title2" color="teum" num>
                    {ratePct(r.data.me.rate)}
                  </Text>
                </View>
              )}
              {r.data.me.rank !== null && !r.data.me.resting ? (
                <Text kind="xs" color="inkSub" num>
                  틈 {minutesKo(r.data.me.gapMinutes)} 중 {minutesKo(r.data.me.filledMinutes)} 채움
                  {r.data.me.hidden ? ' · 순위엔 안 나와요' : ''}
                </Text>
              ) : null}
              <Text kind="xs" color="inkSub">
                {r.data.finalized ? '확정' : '집계 중 · 월요일 낮 12시 확정'}
              </Text>
            </Card>

            {r.data.total < 2 ? (
              <Section>
                <Text kind="sub" color="inkSub">
                  같이 할 사람을 초대하면 순위가 생겨요
                </Text>
                <ListRow first title="그룹에서 초대 링크 보내기" onPress={() => router.push('/groups')} />
              </Section>
            ) : (
              <Section title={period === 'week' ? '이번 주' : '이번 달 누적'}>
                {r.data.items.map((it, i) => (
                  <View key={it.userId} style={i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>
                    <Pressable
                      onPress={() => (it.isMe ? undefined : setOpen(open === it.userId ? null : it.userId))}
                      accessibilityRole="button"
                      accessibilityLabel={`${it.rank}위 ${it.nickname} ${ratePct(it.rate)}${it.isMe ? ', 나' : ', 눌러서 응원'}`}
                      style={styles.row}
                    >
                      <Text kind="strong" num style={styles.rank}>
                        {it.rank}
                      </Text>
                      <Text kind="strong" numberOfLines={1} style={styles.grow}>
                        {it.isMe ? `${it.nickname}(나)` : it.nickname}
                      </Text>
                      <Text kind="sub" num>
                        {ratePct(it.rate)}
                      </Text>
                    </Pressable>
                    {open === it.userId ? (
                      <View style={styles.cheer}>
                        <CheerRow toUserId={it.userId} nickname={it.nickname} sentToday={[]} />
                      </View>
                    ) : null}
                  </View>
                ))}
              </Section>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.xl, gap: space.xl },
  back: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' },
  filters: { gap: space.s },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  me: { flexDirection: 'row', alignItems: 'flex-end', gap: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 44 },
  rank: { width: 24 },
  grow: { flex: 1 },
  cheer: { paddingBottom: space.s },
});
