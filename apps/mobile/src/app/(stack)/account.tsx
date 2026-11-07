// 계정(#131) — 설정 › 내 정보 한 단계 안. 닉네임 · 순위에 나오기(PATCH /me, #88) · 로그아웃 · 모든 기기 · 시간표 지우기 · 탈퇴.
// 확인이 필요한 셋은 화면 안에서 한 번 더 묻는다(브라우저 confirm 창 X).
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmBox, NicknameEdit, Section } from '@/components/settings-parts';
import { ListRow, Pressable, Text, Warn } from '@/components/ui';
import { ApiError, deleteMe, deleteTimetable, getTimetables, logoutAll } from '@/lib/api';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

type Confirm = 'timetable' | 'logoutAll' | 'withdraw' | null;

export default function AccountScreen() {
  const c = usePalette();
  const { me, signOut, refresh } = useSession();
  const timetables = useApi((signal) => getTimetables(signal));
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (timetables.error instanceof ApiError && timetables.error.status === 401) return <Redirect href="/" />;
  if (!me) return null;
  const current = timetables.data?.find((t) => t.isDefault) ?? timetables.data?.[0];
  const count = timetables.data?.length ?? 0;

  const leave = () => {
    signOut();
    router.replace('/');
  };
  const run = async (what: Exclude<Confirm, null>) => {
    setBusy(true);
    setError(null);
    try {
      if (what === 'timetable') {
        if (current) await deleteTimetable(current.id);
        await refresh(); // hasTimetable=false → 1번이 3번으로 보낸다
        router.replace('/');
        return;
      }
      if (what === 'logoutAll') await logoutAll();
      if (what === 'withdraw') await deleteMe();
      leave();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return leave(); // 토큰이 이미 끊겼으면 나간 것으로
      setError(e instanceof ApiError ? e.message : '잠시 문제가 생겼어요. 다시 해 주세요');
      setBusy(false);
      setConfirm(null);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <View>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
            accessibilityRole="button"
            accessibilityLabel="뒤로"
            hitSlop={12}
            style={styles.back}
          >
            <Text kind="sub" color="accent">
              ‹ 뒤로
            </Text>
          </Pressable>
          <Text kind="title">계정</Text>
          <Text kind="sub" color="inkSub">
            {me.name ? `${me.name} · ` : ''}
            {me.email ?? ''}
          </Text>
        </View>

        <Section title="그룹·순위에 보이는 나">
          <NicknameEdit nickname={me.nickname} hideFromRanking={me.hideFromRanking} onSaved={refresh} />
        </Section>

        <Section title="로그인">
          <ListRow first title="로그아웃" onPress={busy ? undefined : leave} />
          {confirm === 'logoutAll' ? (
            <ConfirmBox
              text="다른 기기에서도 다 로그아웃돼요"
              yes="모든 기기에서 로그아웃"
              busy={busy}
              onYes={() => void run('logoutAll')}
              onNo={() => setConfirm(null)}
            />
          ) : (
            <ListRow title="모든 기기에서 로그아웃" onPress={() => setConfirm('logoutAll')} />
          )}
        </Section>

        <Section title="지우기">
          {/* 하나뿐일 때만 여기서 — 여러 개면 기본은 못 지워서(서버 409) 시간표 목록에서 지운다(#32) */}
          {current && count === 1 ? (
            confirm === 'timetable' ? (
              <ConfirmBox
                text="지우면 바로 새 시간표를 넣는 화면으로 가요"
                yes="지우고 새로 넣기"
                busy={busy}
                onYes={() => void run('timetable')}
                onNo={() => setConfirm(null)}
              />
            ) : (
              <ListRow first title="시간표 지우기" onPress={() => setConfirm('timetable')} />
            )
          ) : null}
          {confirm === 'withdraw' ? (
            <ConfirmBox
              text="이름·이메일, 기록, 시간표, 카테고리가 지워지고 그룹에서도 나가요. 같은 구글 계정으로는 다시 가입할 수 없어요. 지난 주 확정 숫자만 이름 없이 남고, 로그인 기록은 90일 뒤 지워져요"
              yes="탈퇴하기"
              busy={busy}
              onYes={() => void run('withdraw')}
              onNo={() => setConfirm(null)}
            />
          ) : (
            <ListRow first={!(current && count === 1)} title="탈퇴" onPress={() => setConfirm('withdraw')} />
          )}
        </Section>

        <View accessibilityLiveRegion="polite" aria-live="polite">
          {error ? <Warn>{error}</Warn> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.xl, gap: space.xl },
  back: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' },
});
