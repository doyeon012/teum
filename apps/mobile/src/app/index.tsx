import { Redirect } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GoogleSignIn } from '@/components/google-sign-in';
import { Button, Loading, Section, Text } from '@/components/ui';
import { apiBaseUrl, getHealth } from '@/lib/api';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

// 1 시작 — 뼈대 확인 + 구글 로그인. 유형을 아직 안 골랐으면(types null) 2번, 시간표가 없으면 3번, 있으면 9번 오늘로(#124).
export default function Index() {
  const c = usePalette();
  const { status, me, hasTimetable, signIn, signOut, refresh, notice } = useSession();
  const health = useApi((signal) => getHealth(signal));

  if (status === 'in' && me && me.types === null) return <Redirect href="/types" />;
  if (status === 'in' && hasTimetable === false) return <Redirect href="/timetable" />;
  if (status === 'in' && hasTimetable) return <Redirect href="/today" />;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={styles.hero}>
        <Text kind="hero">틈</Text>
        <Text kind="sub" color="inkSub">
          내 틈에 맞춰 하는 챌린지
        </Text>
      </View>

      <Section title="로그인">
        {status === 'in' && me ? (
          <View style={styles.body}>
            <Text kind="strong">
              {me.nickname} · {me.name ?? '이름 없음'}
            </Text>
            <Text kind="xs" color="inkSub">
              {me.email}
            </Text>
            {hasTimetable === null ? (
              <>
                {/* 시간표 조회가 잠깐 실패하면 갈 곳을 몰라 여기 멈춤 — 다시 시도(#124) */}
                <Text kind="xs" color="inkSub">
                  내 시간표를 불러오지 못했어요
                </Text>
                <Button onPress={() => void refresh()}>다시 불러오기</Button>
              </>
            ) : null}
            <View style={styles.row}>
              <Button kind="secondary" onPress={signOut}>
                로그아웃
              </Button>
            </View>
          </View>
        ) : status === 'checking' ? (
          <Text kind="sub" color="inkSub">
            확인하는 중…
          </Text>
        ) : (
          <View style={styles.body}>
            {notice ? (
              <Text kind="sub" color="inkSub">
                {notice}
              </Text>
            ) : null}
            {/* 막힌 계정 등 실패는 notice 로 보인다 */}
            <GoogleSignIn onIdToken={(t) => signIn(t).catch(() => undefined)} />
          </View>
        )}
      </Section>

      {health.data ? (
        <Text kind="xs" color="inkSub" numberOfLines={1}>
          API 연결됨 · {health.data.version} · {apiBaseUrl}
        </Text>
      ) : (
        <Loading error={health.error} onRetry={health.reload} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: space.l, paddingTop: space.xxl, gap: space.xl },
  hero: { gap: 2 },
  body: { gap: space.s, paddingTop: space.xs },
  row: { flexDirection: 'row', marginTop: space.xs },
});
