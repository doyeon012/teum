// 팀 대결 초대(#42) — /battle/<12자 코드>. 받는 사람은 상대 그룹 주인: 로그인 → 내가 주인인 그룹 고르기(못 하면 이유) →
// 챌린지 대결이면 우리 팀 챌린지 → 수락 → 다음 주 월요일부터 대결. 그룹 묶음 밖이라 로그아웃이어도 튕기지 않고 로그인을 보여 준다.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GoogleSignIn } from '@/components/google-sign-in';
import { Button, Card, Chip, Empty, Loading, Pressable, ScreenHeader, Section, Text } from '@/components/ui';
import { acceptBattle, ApiError, getBattleInvite } from '@/lib/api';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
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
          <Empty title="끝난 대결 초대" />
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
          <Text kind="sub" color="inkSub">
            확인하는 중…
          </Text>
        </View>
      </SafeAreaView>
    );
  }
  if (status === 'out') {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Text kind="hero">틈</Text>
          <View>
            <Text kind="title2">팀 대결 초대</Text>
            <Text kind="sub" color="inkSub">
              그룹 주인만 수락 가능
            </Text>
          </View>
          {notice ? (
            <Text kind="sub" color="inkSub">
              {notice}
            </Text>
          ) : null}
          <GoogleSignIn onIdToken={(t) => signIn(t).catch(() => undefined)} />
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
      router.replace(`/group/${picked.id}`); // 받은 그룹 화면으로 — 목록엔 대결이 안 보여 받았는지 알 수 없었다(11-17 QA)
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) preview.reload();
      setErr(e instanceof ApiError ? e.message : '수락 실패');
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        {/* 닫기 → 홈(11-17 #165 — 링크로 들어와 받지 않고 나갈 길이 없었음) */}
        <ScreenHeader title="팀 대결 초대" back={{ label: '닫기', onPress: () => router.replace('/') }} />
        <Card style={styles.hero}>
          <Text kind="title2">‘{p.groupName}’의 팀 대결 신청</Text>
          <Text kind="sub" color="inkSub" num>
            {p.ownerNickname}님 팀 · {p.memberCount}명 ·{' '}
            {p.mode === 'avg' ? '그룹 챌린지 전부 평균' : `챌린지 ‘${p.challengeName ?? ''}’`}
          </Text>
          <Text kind="xs" color="inkSub">
            평균 달성률 대결 · 다음 주 월요일부터 매주
          </Text>
        </Card>

        {p.myGroups.length === 0 ? (
          <Text kind="sub" color="inkSub">
            내가 주인인 그룹 없음
          </Text>
        ) : (
          <>
            <Section title="우리 팀">
              {p.myGroups.map((g, i) => {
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
                      i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
                      g.blocked ? styles.off : null,
                    ]}
                  >
                    <Text kind="strong" style={styles.grow} numberOfLines={1}>
                      {g.name}
                    </Text>
                    <Text kind="xs" color="inkSub" num numberOfLines={1} style={styles.shrink}>
                      {g.blocked ?? `${g.memberCount}명`}
                    </Text>
                    <Text kind="strong" color={on ? 'accent' : 'inkSub'} aria-hidden style={styles.check}>
                      {on ? '✓' : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </Section>
            {needChallenge && picked ? (
              picked.challenges.length ? (
                <Section title="우리 팀 챌린지">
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
                </Section>
              ) : (
                <Text kind="sub" color="inkSub">
                  그룹 챌린지 없음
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
  pad: { paddingHorizontal: space.l, paddingTop: space.xxl, paddingBottom: space.xl, gap: space.l },
  hero: { gap: space.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 46, paddingVertical: space.s },
  off: { opacity: 0.5 },
  check: { width: 16, textAlign: 'right' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, paddingTop: space.xs },
  grow: { flex: 1 },
  shrink: { flexShrink: 1, maxWidth: '50%' },
});
