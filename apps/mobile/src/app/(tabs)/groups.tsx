// 그룹 — (11-07 #131) 다른 사람과 얽힌 것만: 순위 한 줄(→ 30번, '친구' = 지금 같은 그룹 사람) · 내 그룹(12번: 링크·남들 진행·대결) · + 그룹 만들기. 내 순위 한 줄(→ 30번) · 내 그룹(12번, 링크·대결·그룹 챌린지) · + 그룹 만들기.
// 그룹 챌린지 카드 자체는 '이번 주' 탭의 챌린지 칸에도 나온다(목표·기록은 거기서).
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CreateGroup } from '@/components/group-section';
import { Card, ListRow, Loading, Pressable, Text } from '@/components/ui';
import { ApiError, getGroups, getRankings } from '@/lib/api';
import { ratePct } from '@/lib/ranking';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

// 12 '내 순위'(#124 → #131 카드로) — 친구 범위 이번 주 상위 3명 + 나(3위 밖이면). 나뿐이면 안 보임. 누르면 30번
function RankCard({ groups }: { groups: unknown[] }) {
  const c = usePalette();
  const r = useApi((signal) => getRankings({ scope: 'friends', period: 'week' }, signal), [groups]);
  if (!r.data || r.data.total < 2) return null;
  const top = r.data.items.slice(0, 3);
  const meRow = r.data.items.find((x) => x.isMe);
  const rows = meRow && !top.some((x) => x.isMe) ? [...top, meRow] : top;
  return (
    <Card>
      <Pressable
        onPress={() => router.push('/rankings')}
        accessibilityRole="button"
        accessibilityLabel="이번 주 순위 전체 보기"
        style={styles.rankHead}
      >
        <Text kind="sub" color="inkSub" style={styles.grow}>
          이번 주 순위 · {r.data.finalized ? '확정' : '집계 중'}
        </Text>
        <Text kind="sub" color="accent">
          전체 ›
        </Text>
      </Pressable>
      {rows.map((x, i) => (
        <View key={x.userId} style={[styles.rankRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
          <Text kind="strong" color={x.isMe ? 'accent' : 'ink'} num style={styles.rankNo}>
            {x.rank}
          </Text>
          <Text kind="strong" color={x.isMe ? 'accent' : 'ink'} numberOfLines={1} style={styles.grow}>
            {x.isMe ? `${x.nickname}(나)` : x.nickname}
          </Text>
          <Text kind="sub" num>
            {ratePct(x.rate)}
          </Text>
        </View>
      ))}
    </Card>
  );
}

export default function GroupsScreen() {
  const c = usePalette();
  const groups = useApi((signal) => getGroups(signal));
  const focused = useRef(false);
  const { reload } = groups;
  useFocusEffect(
    useCallback(() => {
      if (focused.current) reload();
      focused.current = true;
    }, [reload]),
  );
  if (groups.error instanceof ApiError && groups.error.status === 401) return <Redirect href="/" />;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <View style={styles.titleRow}>
          <Text kind="title" style={styles.grow}>
            그룹
          </Text>
        </View>
        {!groups.data ? (
          <Loading error={groups.error} onRetry={groups.reload} />
        ) : (
          <>
            {groups.data.length ? <RankCard groups={groups.data} /> : null}
            {groups.data.length ? (
              // 그룹이 여러 개여도 한 줄씩 — 누르면 그룹 화면(링크·같이 하는 챌린지·대결·나가기, #131)
              <Card>
                {groups.data.map((g, i) => {
                  const going = g.challenges.filter((x) => x.joined).length;
                  return (
                    <ListRow
                      key={g.id}
                      first={i === 0}
                      title={g.name}
                      sub={`${g.members.length}명${g.challenges.length ? ` · 같이 하는 챌린지 ${g.challenges.length}` : ''}${g.cheers.length ? ` · 응원 ${g.cheers.length}` : ''}`}
                      right={going ? `내 것 ${going}` : undefined}
                      onPress={() => router.push({ pathname: '/group/[id]', params: { id: g.id } })}
                    />
                  );
                })}
              </Card>
            ) : (
              <Card>
                <Text kind="strong">아직 그룹이 없어요</Text>
                <Text kind="sub" color="inkSub">
                  그룹을 만들고 링크를 보내 보세요. 목표는 각자 정해요
                </Text>
              </Card>
            )}
            <CreateGroup onCreated={groups.reload} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingVertical: space.xl, gap: space.m },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  rankHead: { flexDirection: 'row', alignItems: 'center', minHeight: 28 },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 40 },
  rankNo: { width: 20 },
});
