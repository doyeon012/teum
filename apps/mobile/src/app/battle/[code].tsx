// 팀 대결 초대(#42) — /battle/<12자 코드>. 받는 사람은 상대 그룹 주인: 로그인 → 내가 주인인 그룹 고르기(못 하면 이유) →
// 챌린지 대결이면 우리 팀 챌린지 → 수락 → 다음 주 월요일부터 대결. 그룹 묶음 밖이라 로그아웃이어도 튕기지 않고 로그인을 보여 준다.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GoogleSignIn } from '@/components/google-sign-in';
import { Button, Card, Chip, Empty, Loading, Pressable, Text } from '@/components/ui';
import { acceptBattle, ApiError, getBattleInvite } from '@/lib/api';
import { useSession } from '@/lib/session';
import { radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

export default function BattleInviteScreen() {
  const c = usePalette();
  const params = useLocalSearchParams<{ code?: string }>();
  const code =
    typeof params.code === 'string' && /^[A-Za-z2-7]{12}$/.test(params.code) ? params.code.toUpperCase() : null;
  const { status, me, signIn, notice } = useSession();
  const preview = useApi(
    async (signal) => (code && status === 'in' ? getBattleInvite(code, signal) : null),
    [code, status],
  );
  const [groupId, setGroupId] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const ended = !code || (preview.error instanceof ApiError && preview.error.status === 404);
  if (ended) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Empty title="끝난 대결 초대예요" body="이미 수락했거나 초대한 팀이 취소했어요. 새 링크를 받아요" />
          <Button kind="secondary" onPress={() => router.replace('/')}>
            틈 열기
          </Button>
        </View>
      </SafeAreaView>
    );
  }
  if (status === 'checking') {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Text color="inkSub">확인하는 중…</Text>
        </View>
      </SafeAreaView>
    );
  }
  if (status === 'out') {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Text kind="hero">틈</Text>
          <Card>
            <Text kind="title2">팀 대결 초대가 왔어요</Text>
            <Text kind="sub" color="inkSub">
              그룹 주인이 로그인하면 우리 팀으로 받을 수 있어요
            </Text>
            {notice ? <Text color="inkSub">{notice}</Text> : null}
            <GoogleSignIn onIdToken={(t) => signIn(t).catch(() => undefined)} />
          </Card>
        </View>
      </SafeAreaView>
    );
  }
  if (!preview.data) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Loading error={preview.error} onRetry={preview.reload} />
        </View>
      </SafeAreaView>
    );
  }

  const p = preview.data;
  const usable = p.myGroups.filter((g) => !g.blocked);
  const picked = p.myGroups.find((g) => g.id === (groupId ?? (usable.length === 1 ? usable[0].id : null)));
  const needChallenge = p.mode === 'challenge';
  const accept = async () => {
    if (!picked || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await acceptBattle(code, { groupId: picked.id, ...(needChallenge && challengeId ? { challengeId } : {}) });
      router.replace('/challenges');
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) preview.reload();
      setErr(e instanceof ApiError ? e.message : '수락하지 못했어요');
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <Text kind="hero">틈</Text>
        <Card>
          <Text kind="title2">‘{p.groupName}’이 팀 대결을 신청했어요</Text>
          <Text kind="sub" color="inkSub" num>
            {p.ownerNickname}님 팀 · {p.memberCount}명 ·{' '}
            {p.mode === 'avg' ? '그룹 챌린지 전부 평균' : `챌린지 ‘${p.challengeName ?? ''}’`}
          </Text>
          <Text kind="xs" color="inkSub">
            각자 목표를 얼마나 채웠는지(평균 달성률)로 겨뤄요. 수락하면 다음 주 월요일부터, 매주 이어져요
          </Text>
        </Card>

        {p.myGroups.length === 0 ? (
          <Text kind="sub" color="inkSub">
            내가 주인인 그룹이 없어요. 대결은 그룹 주인이 받아요
          </Text>
        ) : (
          <>
            <Text kind="strong">우리 팀</Text>
            {p.myGroups.map((g) => {
              const on = picked?.id === g.id;
              return (
                <Pressable
                  key={g.id}
                  onPress={() => (g.blocked ? undefined : (setGroupId(g.id), setChallengeId(null)))}
                  disabled={!!g.blocked}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on, disabled: !!g.blocked }}
                  style={[
                    styles.item,
                    {
                      borderColor: on ? c.accent : c.line,
                      backgroundColor: on ? c.soft : 'transparent',
                      opacity: g.blocked ? 0.5 : 1,
                    },
                  ]}
                >
                  <Text kind="body2" style={styles.grow}>
                    {g.name}
                  </Text>
                  <Text kind="xs" color="inkSub" num>
                    {g.blocked ?? `${g.memberCount}명`}
                  </Text>
                </Pressable>
              );
            })}
            {needChallenge && picked ? (
              picked.challenges.length ? (
                <>
                  <Text kind="strong">우리 팀 챌린지</Text>
                  <View style={styles.chips}>
                    {picked.challenges.map((ch) => (
                      <Chip
                        key={ch.id}
                        label={ch.name}
                        on={challengeId === ch.id}
                        onPress={() => setChallengeId(ch.id)}
                      />
                    ))}
                  </View>
                </>
              ) : (
                <Text kind="sub" color="inkSub">
                  챌린지 대결이라 그룹 챌린지가 하나 있어야 해요. 그룹에서 먼저 만들어요
                </Text>
              )
            ) : null}
            <Button onPress={() => void accept()} busy={busy} disabled={!picked || (needChallenge && !challengeId)}>
              대결 받기
            </Button>
          </>
        )}
        {me ? (
          <Text kind="xs" color="inkSub">
            {me.nickname} 계정
          </Text>
        ) : null}
        {err ? (
          <Text kind="sub" color="inkSub" accessibilityLiveRegion="polite">
            {err}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.xl - 4, paddingTop: space.xl, paddingBottom: space.xl, gap: space.m },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    borderWidth: 1,
    borderRadius: radius.m,
    padding: space.m,
    minHeight: 44,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  grow: { flex: 1 },
});
