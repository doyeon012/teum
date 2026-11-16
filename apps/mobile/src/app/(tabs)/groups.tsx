// 그룹 — (#153 시안 v2) 이번 주 친구 리그(트로피 · D-day · 내 자리 · 금은동 상위 3명 → 30번 전체) → 내 그룹 목록(→ 그룹 화면) → + 그룹 만들기.
// '친구' = 지금 같은 그룹 사람 전부(GET /rankings). 그룹 챌린지 카드 자체는 챌린지 탭에도 나온다(목표·기록은 거기서).
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CreateGroup } from '@/components/group-section';
import { Avatar, LeagueCard } from '@/components/league';
import { AddButton, Card, Loading, Pressable, Text } from '@/components/ui';
import { ApiError, getGroups, getRankings } from '@/lib/api';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { useLook, usePalette } from '@/lib/use-palette';

export default function GroupsScreen() {
  const c = usePalette();
  const look = useLook(); // 간격 설정이 화면 양옆 · 칸 사이도(#161)
  const [creating, setCreating] = useState(false); // 머리 '+' → 맨 위 그룹 만들기 카드
  const groups = useApi((signal) => getGroups(signal));
  const rank = useApi((signal) => getRankings({ scope: 'friends', period: 'week' }, signal));
  const focused = useRef(false);
  const { reload } = groups;
  const { reload: reloadRank } = rank;
  useFocusEffect(
    useCallback(() => {
      if (focused.current) {
        reload();
        reloadRank();
      }
      focused.current = true;
    }, [reload, reloadRank]),
  );
  if (groups.error instanceof ApiError && groups.error.status === 401) return <Redirect href="/" />;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={[styles.pad, { paddingHorizontal: look.gutter, gap: look.gap }]}>
        <View style={styles.titleRow}>
          <Text kind="title2" accessibilityRole="header" style={styles.grow}>
            그룹
          </Text>
          <AddButton onPress={() => setCreating(true)} label="그룹 만들기" />
        </View>
        <CreateGroup open={creating} onClose={() => setCreating(false)} onCreated={groups.reload} />
        {!groups.data ? (
          <Loading error={groups.error} onRetry={groups.reload} />
        ) : (
          <>
            {groups.data.length && rank.data ? (
              <LeagueCard
                data={rank.data}
                title="이번 주 친구 리그"
                allHref="/rankings"
                onInvite={() => router.push({ pathname: '/group/[id]', params: { id: groups.data![0].id } })}
              />
            ) : null}
            {groups.data.length ? (
              <>
                {/* 칸 머리 = 홈 '지금 하기 좋은 것'과 같은 모양(제목 왼쪽 · 개수 오른쪽) */}
                <View style={styles.sec}>
                  <Text kind="strong" style={styles.grow} accessibilityRole="header">
                    내 그룹
                  </Text>
                  <Text kind="sub" color="inkSub" num>
                    {`${groups.data.length}개`}
                  </Text>
                </View>
                <Card style={styles.list}>
                  {groups.data.map((g, i) => {
                    const avgs = g.challenges.map((x) => x.average).filter((x): x is number => x !== null);
                    const avg = avgs.length ? Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 100) : null;
                    return (
                      <Pressable
                        key={g.id}
                        onPress={() => router.push({ pathname: '/group/[id]', params: { id: g.id } })}
                        accessibilityRole="button"
                        accessibilityLabel={`${g.name}, ${g.members.length}명${avg !== null ? `, 평균 ${avg}%` : ''}`}
                        style={[
                          styles.li,
                          i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
                        ]}
                      >
                        <View style={styles.avs}>
                          {g.members.slice(0, 3).map((m, k) => (
                            <View key={k} style={k > 0 ? styles.avOver : undefined}>
                              <Avatar name={m.nickname} size={28} ring={c.surface} />
                            </View>
                          ))}
                        </View>
                        <View style={styles.grow}>
                          <Text kind="row" numberOfLines={1}>
                            {g.name}
                          </Text>
                          <Text kind="xs" color="inkSub" numberOfLines={1}>
                            {`${g.members.length}명${g.challenges.length ? ` · 챌린지 ${g.challenges.length}` : ''}`}
                          </Text>
                        </View>
                        <View style={styles.val}>
                          {avg === null ? (
                            <Text kind="xs" color="inkSub">
                              기록 없음
                            </Text>
                          ) : (
                            <>
                              <Text kind="row" num>
                                {`${avg}%`}
                              </Text>
                              <Text kind="xs" color="inkSub">
                                평균
                              </Text>
                            </>
                          )}
                        </View>
                        <Text kind="sub" color="inkSub" aria-hidden>
                          ›
                        </Text>
                      </Pressable>
                    );
                  })}
                </Card>
              </>
            ) : (
              <Card>
                <Text kind="row">그룹 없음</Text>
              </Card>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.xl, gap: space.m },
  titleRow: { flexDirection: 'row', alignItems: 'center', minHeight: 40 }, // 탭 제목 줄 — 네 탭 같게
  title: { minHeight: 34, textAlignVertical: 'center' },
  sec: { flexDirection: 'row', alignItems: 'baseline', marginTop: space.xs },
  grow: { flex: 1, minWidth: 0 },
  list: { paddingVertical: space.xs, gap: 0 },
  li: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.m },
  avs: { flexDirection: 'row', width: 64 },
  avOver: { marginLeft: -10 },
  val: { alignItems: 'flex-end' },
});
