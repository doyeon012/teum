// 18 설정 — 아래 탭 맨 오른쪽(11-07 #131). 토스식: 상자 없이 칸 이름 + 목록 줄, 한 단계 안으로(계정).
// 첫 화면은 짧게: 내 정보(→ 계정: 닉네임·순위·로그아웃·탈퇴) · 내 틈(유형·시간표) · 앱(알림·화면) · 도움(카테고리·문의·앱에 연결·관리자).
import { Redirect, router } from 'expo-router';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LinkCodeRow, Section } from '@/components/settings-parts';
import { Chip, ListRow, Pressable, Text } from '@/components/ui';
import { FEATURES } from '@/lib/features';
import { ApiError, getNotificationPrefs, getReview, getTimetables } from '@/lib/api';
import { useSession } from '@/lib/session';
import { space, TEUM_COLORS } from '@/lib/theme';
import { useTheme } from '@/lib/theme-context';
import { THEME_PREFS } from '@/lib/theme-store';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';
import { USER_TYPE_OPTIONS } from '@/lib/user-types';

export default function SettingsScreen() {
  const c = usePalette();
  const { me } = useSession();
  const { pref, setPref, color, setColor, scheme } = useTheme();
  const timetables = useApi((signal) => getTimetables(signal));
  const notifyPrefs = useApi((signal) => getNotificationPrefs(signal)); // 알림 요약(#28) — 실패하면 비움
  const review = useApi((signal) => getReview('current', signal)); // 내 기록 숫자(연속·최고·올해 챌린지) — 실패하면 칸만 숨김

  if (timetables.error instanceof ApiError && timetables.error.status === 401) return <Redirect href="/" />;
  if (!me) return null;

  const typeText =
    me.types && me.types.length > 0
      ? me.types
          .map((k) => (k === 'custom' ? me.customType : USER_TYPE_OPTIONS.find((o) => o.key === k)?.label))
          .filter(Boolean)
          .join(' · ')
      : '안 골랐어요';
  const current = timetables.data?.find((t) => t.isDefault) ?? timetables.data?.[0];
  const count = timetables.data?.length ?? 0;
  const on = notifyPrefs.data?.prefs.filter((x) => x.enabled).length;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <Text kind="title">설정</Text>

        {/* 내 정보 — 누르면 계정(닉네임·순위·로그아웃·탈퇴) */}
        <Pressable
          onPress={() => router.push('/account')}
          accessibilityRole="button"
          accessibilityLabel={`${me.name ?? ''} ${me.nickname}, 계정`}
          style={styles.profile}
        >
          <View style={[styles.avatar, { backgroundColor: c.soft }]}>
            <Text kind="title2" color="accent">
              {(me.nickname || me.name || '틈').slice(0, 1)}
            </Text>
          </View>
          <View style={styles.grow}>
            <Text kind="title2" numberOfLines={1}>
              {me.nickname}
            </Text>
            <Text kind="xs" color="inkSub" numberOfLines={1}>
              {me.name ? `${me.name} · ` : ''}
              {me.email ?? ''}
            </Text>
          </View>
          <Text kind="sub" color="inkSub" aria-hidden>
            ›
          </Text>
        </Pressable>

        {/* 내 기록 숫자 3칸(#131) — 회고 '쌓인 것'과 같은 값 */}
        {review.data ? (
          <View style={[styles.stats, { backgroundColor: c.surface }]}>
            {[
              { label: '연속', value: `${review.data.streak}주` },
              { label: '최고 연속', value: `${review.data.bestStreak}주` },
              { label: '올해 챌린지', value: `${review.data.yearChallenges}개` },
            ].map((x, i) => (
              <View
                key={x.label}
                accessible
                accessibilityLabel={`${x.label} ${x.value}`}
                style={[styles.stat, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.line }]}
              >
                <Text kind="title2" num>
                  {x.value}
                </Text>
                <Text kind="xs" color="inkSub">
                  {x.label}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        <Section title="내 틈">
          <ListRow first title="유형" right={typeText} onPress={() => router.push('/types')} a11y={`유형 ${typeText}, 바꾸기`} />
          <ListRow
            title="시간표"
            right={current ? `${current.name}${count > 1 ? ` 외 ${count - 1}개` : ''}` : '없음'}
            onPress={() => router.push('/timetable')}
          />
        </Section>

        <Section title="앱">
          <ListRow
            first
            title="알림"
            sub={Platform.OS === 'web' ? '앱에서만 와요' : undefined}
            right={on !== undefined ? `${on}개 켜짐` : undefined}
            onPress={() => router.push('/notify')}
          />
          <View style={[styles.themeRow, { borderTopColor: c.line }]}>
            <Text kind="strong" style={styles.grow}>
              화면
            </Text>
            <View style={styles.chips} accessibilityRole="radiogroup">
              {THEME_PREFS.map((t) => (
                <Chip key={t.key} label={t.label} on={pref === t.key} onPress={() => setPref(t.key)} />
              ))}
            </View>
          </View>
          {/* 틈 색(#131) — 채운 틈(진행 바·띠·막대)에 쓰는 색 하나. 이 기기에만 */}
          <View style={[styles.themeRow, { borderTopColor: c.line }]}>
            <Text kind="strong" style={styles.grow}>
              틈 색
            </Text>
            <View style={styles.dots} accessibilityRole="radiogroup">
              {TEUM_COLORS.map((t) => (
                <Pressable
                  key={t.key}
                  onPress={() => setColor(t.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: color === t.key }}
                  accessibilityLabel={`틈 색 ${t.label}`}
                  hitSlop={6}
                  style={[styles.dotRing, { borderColor: color === t.key ? c.ink : 'transparent' }]}
                >
                  <View style={[styles.dot, { backgroundColor: t[scheme] }]} />
                </Pressable>
              ))}
            </View>
          </View>
        </Section>

        <Section title="도움">
          <ListRow first title="카테고리" onPress={() => router.push('/categories')} />
          <ListRow title="문의하기" onPress={() => router.push('/inquiry')} />
          {FEATURES.linkCode && Platform.OS === 'web' ? <LinkCodeRow /> : null}
          {me.role === 'admin' ? <ListRow title="관리자" onPress={() => router.push('/admin/users')} /> : null}
        </Section>

        <Text kind="xs" color="inkSub" style={styles.footer}>
          틈 · 내 틈에 맞춰 하는 챌린지
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.xl, gap: space.xl },
  grow: { flex: 1 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 56 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', gap: space.xs },
  dots: { flexDirection: 'row', gap: 6 },
  stats: { flexDirection: 'row', borderRadius: 12, paddingVertical: space.m },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  footer: { textAlign: 'center', marginTop: space.s },
  dotRing: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 18, height: 18, borderRadius: 9 },
  themeRow: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 46, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: space.s },
});
