// 그룹 화면(#131, #153 위에 그룹 안 리그 보드) — 그룹 탭 목록에서 한 그룹을 누르면 여기. 카드 내용은 components/group-section.tsx GroupCard 그대로
// (초대 링크 · 받은 응원 · 같이 하는 챌린지(남들 진행) · 다른 그룹과 대결 · 링크 다시 만들기 · 나가기).
import { Redirect, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useRef } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GroupCard } from '@/components/group-section';
import { LeagueCard } from '@/components/league';
import { Loading, ScreenHeader } from '@/components/ui';
import { ApiError, getGroups, getRankings } from '@/lib/api';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

export default function GroupScreen() {
  const c = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // 대결 신청 칸은 화면 맨 아래 — 펼치면 다 그려진 뒤 끝까지 내린다(안 그러면 '초대 링크 만들기'가 화면 밖, 11-17 QA)
  const toEnd = () => setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  const groups = useApi((signal) => getGroups(signal));
  // 그룹 안 순위(#153) — 그룹 탭 친구 리그와 같은 보드
  const rank = useApi((signal) => getRankings({ scope: 'group', period: 'week', groupId: id }, signal), [id]);
  if (groups.error instanceof ApiError && groups.error.status === 401) return <Redirect href="/" />;
  const group = groups.data?.find((g) => g.id === id);
  // 나갔거나 닫힌 그룹이면 목록으로
  if (groups.data && !group) return <Redirect href="/groups" />;
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView ref={scroll} contentContainerStyle={styles.pad}>
        <ScreenHeader title={group?.name ?? '그룹'} back={{ fallback: '/groups' }} />
        {/* 리그 — 2명 이상이면 전원 순위, 혼자면 '지난주 나'(LeagueCard 안에서 갈림, 11-13) */}
        {group && rank.data ? <LeagueCard data={rank.data} title="이번 주 리그" all /> : null}
        {group ? (
          <GroupCard group={group} onChanged={groups.reload} onGrow={toEnd} />
        ) : (
          <Loading error={groups.error} onRetry={groups.reload} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingVertical: space.xl, gap: space.m },
});
