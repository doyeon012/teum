// 초대 링크(#38) — /invite/<코드>?c=<챌린지>. 로그인 전에도 보인다(GET /invites 공개): "○○님이 아침반에 초대했어요".
// 순서(11-02 결정): 로그인 → 들어가기(그룹 참여) → c 가 있으면 13번 참여 모드에서 내 목표 → 처음 온 사람은 그다음 유형·시간표.
// 그룹 묶음((tabs)·(stack)) 밖이라 로그아웃이어도 1번으로 튕기지 않는다. 1번(index)의 갈래 규칙은 '/' 로 보내서 그대로 쓴다.
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GoogleSignIn } from '@/components/google-sign-in';
import { Button, Card, Empty, Loading, Section, Text, Warn } from '@/components/ui';
import { acceptInvite, ApiError, getInvite } from '@/lib/api';
import { parseInviteCode } from '@/lib/invite';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

export default function InviteScreen() {
  const c = usePalette();
  const params = useLocalSearchParams<{ code?: string; c?: string }>();
  const code = parseInviteCode(params.code);
  const challengeId = typeof params.c === 'string' && params.c ? params.c : null;
  const { status, me, hasTimetable, signIn, notice } = useSession();
  const preview = useApi(async (signal) => (code ? getInvite(code, challengeId, signal) : null), [code, challengeId]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const ended = !code || (preview.error instanceof ApiError && preview.error.status === 404);
  if (ended) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Empty title="끝난 초대예요" body="보낸 사람에게 새 링크를 받아 주세요" />
          <Button kind="secondary" onPress={() => router.replace('/')}>
            틈 열기
          </Button>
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
  const enter = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await acceptInvite(code);
      // 같이 하자는 챌린지가 있고 아직 안 들어갔으면 내 목표부터(13번 참여 모드). 아니면 1번 갈래(처음이면 유형·시간표) 또는 챌린지 탭
      const target = challengeId ? res.group.challenges.find((x) => x.id === challengeId && !x.joined) : undefined;
      if (target) router.replace({ pathname: '/challenges/new', params: { join: target.id } });
      else if (me?.types === null || hasTimetable === false) router.replace('/' as Href);
      else router.replace('/groups');
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) preview.reload(); // 그 사이 링크가 바뀜 → '끝난 초대'
      setErr(e instanceof ApiError ? e.message : '들어가지 못했어요');
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={styles.pad}>
        <Text kind="hero">틈</Text>
        <Card style={styles.hero}>
          <Text kind="title2">
            {p.inviterNickname}님이 ‘{p.groupName}’에 초대했어요
          </Text>
          <Text kind="sub" color="inkSub" num>
            지금 {p.memberCount}명 · 목표는 각자 내 틈에 맞춰 정해요
          </Text>
          {p.challenge ? <Text kind="strong">같이 할 챌린지 · {p.challenge.name}</Text> : null}
        </Card>

        {p.full ? <Warn>그룹이 가득 찼어요(10명) · 멤버가 아니면 못 들어가요</Warn> : null}
        {status === 'checking' ? (
          <Text kind="sub" color="inkSub">
            확인하는 중…
          </Text>
        ) : status === 'out' ? (
          <Section title="로그인하면 바로 들어가요">
            <View style={styles.login}>
              {notice ? (
                <Text kind="sub" color="inkSub">
                  {notice}
                </Text>
              ) : null}
              <GoogleSignIn onIdToken={(t) => signIn(t).catch(() => undefined)} />
            </View>
          </Section>
        ) : (
          <>
            <Button onPress={() => void enter()} busy={busy}>
              {p.challenge ? '들어가서 같이 하기' : '들어가기'}
            </Button>
            {me ? (
              <Text kind="xs" color="inkSub">
                {me.nickname} 계정으로 들어가요
              </Text>
            ) : null}
          </>
        )}
        {err ? (
          <Text kind="sub" color="inkSub" accessibilityLiveRegion="polite">
            {err}
          </Text>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xxl, gap: space.l },
  hero: { gap: space.xs },
  login: { gap: space.s, paddingTop: space.xs },
});
