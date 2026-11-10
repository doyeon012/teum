// 18 설정 — (#163) 탭이 아니라 홈 오른쪽 위 톱니에서 여는 스택 화면(뒤로 = 홈). (#155 시안 v2) 한 화면, 스크롤 없이: 프로필 카드(나의 한 달) → 묶음 둘(유형 · 시간표 · 카테고리 / 알림 · 화면 · 문의 · 관리자) → 바닥 버전.
// 줄 = 아이폰 설정식 아이콘 타일 · 이름 · 값 · ›. 화면은 시트(components/look-sheet.tsx). 계정(닉네임 · 순위 · 로그아웃 · 탈퇴)은 프로필 카드를 눌러서.
import Constants from 'expo-constants';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/league';
import { LookSheet } from '@/components/look-sheet';
import { LinkCodeRow } from '@/components/settings-parts';
import { Card, IconTile, Pressable, Text } from '@/components/ui';
import type { IconKey } from '@/lib/challenge-icon';
import { FEATURES } from '@/lib/features';
import { LOOK_STYLES } from '@/lib/look';
import { ApiError, getCategories, getMyStats, getNotificationPrefs, getTimetables } from '@/lib/api';
import { monthLabel } from '@/lib/month';
import { useSession } from '@/lib/session';
import { minutesKo } from '@/lib/time';
import { radius, space, TEUM_COLORS } from '@/lib/theme';
import { useTheme } from '@/lib/theme-context';
import { useApi } from '@/lib/use-api';
import { useEdge, useLook, usePalette } from '@/lib/use-palette';
import { USER_TYPE_OPTIONS } from '@/lib/user-types';

export default function SettingsScreen() {
  const c = usePalette();
  const lk = useLook(); // 간격 설정이 화면 양옆 · 칸 사이도(#161)
  const edge = useEdge(); // 직접 그린 흰 상자도 카드 테두리(#156)
  const k = useLook();
  const { me } = useSession();
  const { color, scheme, look } = useTheme();
  const [lookOpen, setLookOpen] = useState(false);
  const timetables = useApi((signal) => getTimetables(signal));
  const notifyPrefs = useApi((signal) => getNotificationPrefs(signal)); // 알림 요약(#28) — 실패하면 비움
  const cats = useApi((signal) => getCategories(false, signal));
  const stats = useApi((signal) => getMyStats(signal)); // 나의 한 달(#155) — 실패하면 숫자만 비움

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
  const catN = cats.data?.filter((x) => !x.hidden).length;
  const teum = TEUM_COLORS.find((x) => x.key === color) ?? TEUM_COLORS[0];
  const s = stats.data;
  const version = Constants.expoConfig?.version ?? '';

  const rows1: Row[] = [
    { icon: 'person', title: '유형', value: typeText, go: '/types' },
    {
      icon: 'calendar',
      title: '시간표',
      value: current ? `${current.name}${count > 1 ? ` 외 ${count - 1}개` : ''}` : '없음',
      go: '/timetable',
    },
    { icon: 'tag', title: '카테고리', value: catN !== undefined ? `${catN}개` : '', go: '/categories' },
  ];
  const rows2: Row[] = [
    {
      icon: 'bell',
      title: '알림',
      value: Platform.OS === 'web' ? '앱에서만' : on !== undefined ? `${on}개 켜짐` : '',
      go: '/notify',
    },
    {
      icon: 'palette',
      title: '화면',
      value: `${LOOK_STYLES.find((x) => x.key === look.style)?.label ?? '정석'} · ${teum.label}`,
      swatch: teum[scheme],
      onPress: () => setLookOpen(true),
    },
    { icon: 'chat', title: '문의하기', value: '', go: '/inquiry' },
    ...(me.role === 'admin' ? [{ icon: 'wrench', title: '관리자', value: '', go: '/admin/users' } as Row] : []),
  ];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={[styles.pad, { paddingHorizontal: lk.gutter, gap: lk.gap }]}>
        <View style={styles.head}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/today'))}
            accessibilityRole="button"
            accessibilityLabel="홈으로"
            hitSlop={12}
            style={styles.back}
          >
            <Text kind="sub" color="accent">
              ‹ 뒤로
            </Text>
          </Pressable>
          <Text kind="title2" accessibilityRole="header" style={styles.title}>
            설정
          </Text>
        </View>

        {/* 프로필 카드 = 나의 한 달. 누르면 계정 */}
        <Pressable
          onPress={() => router.push('/account')}
          accessibilityRole="button"
          accessibilityLabel={`${me.nickname}, 계정`}
          style={[styles.me, edge, { borderRadius: k.radiusCard }]}
        >
          <View style={styles.meTop}>
            <Avatar name={me.nickname || me.name || '틈'} size={40} />
            <View style={styles.grow}>
              <Text kind="strong" numberOfLines={1}>
                {me.nickname}
              </Text>
              <Text kind="xs" color="inkSub" numberOfLines={1}>
                {me.name ? `${me.name} · ` : ''}구글 계정
              </Text>
            </View>
            <Text kind="sub" color="inkSub" aria-hidden>
              ›
            </Text>
          </View>
          <View style={styles.dash}>
            {[
              [
                `${s ? monthLabel(s.month).replace(/^\d+년 /, '') : '이번 달'} 채운 시간`,
                s ? minutesKo(s.monthFilledMinutes) : '—',
                1.3,
              ],
              ['평균 채움', s && s.monthRate !== null ? `${Math.round(s.monthRate * 100)}%` : '—', 1],
              ['연속', s ? `${s.streakWeeks}주` : '—', 1],
            ].map(([label, value, flex]) => (
              <View
                key={label as string}
                style={[styles.dashBox, { backgroundColor: c.soft, flex: flex as number }]}
                accessible
                accessibilityLabel={`${label} ${value}`}
              >
                <Text kind="xs" color="inkSub" numberOfLines={1}>
                  {label as string}
                </Text>
                <Text kind="row" num numberOfLines={1}>
                  {value as string}
                </Text>
              </View>
            ))}
          </View>
          {s ? (
            <>
              <View style={styles.spark} accessible accessibilityLabel="최근 6주 채움률">
                {s.recent.map((w, i) => (
                  <View key={w.weekStart} style={styles.sparkCol}>
                    <View
                      style={[
                        styles.sparkBar,
                        {
                          height: `${Math.max(w.rate === null ? 0 : w.rate * 100, 8)}%`,
                          backgroundColor: w.rate === null ? c.soft : c.teum,
                          opacity: i === s.recent.length - 1 ? 1 : 0.4,
                        },
                      ]}
                    />
                  </View>
                ))}
              </View>
              <View style={styles.ends}>
                <Text kind="xs" color="inkSub">
                  6주 전
                </Text>
                <Text kind="xs" color="inkSub">
                  이번 주
                </Text>
              </View>
            </>
          ) : null}
        </Pressable>

        <Card style={styles.list}>
          {rows1.map((r, i) => (
            <SettingRow key={r.title} r={r} line={i > 0} />
          ))}
        </Card>
        <Card style={styles.list}>
          {rows2.map((r, i) => (
            <SettingRow key={r.title} r={r} line={i > 0} />
          ))}
          {FEATURES.linkCode && Platform.OS === 'web' ? <LinkCodeRow /> : null}
        </Card>

        <Text kind="xs" color="inkSub" style={styles.footer}>
          {`틈 ${version}`}
        </Text>
      </ScrollView>
      <LookSheet open={lookOpen} onClose={() => setLookOpen(false)} />
    </SafeAreaView>
  );
}

type Row = { icon: IconKey; title: string; value: string; go?: string; onPress?: () => void; swatch?: string };

function SettingRow({ r, line }: { r: Row; line: boolean }) {
  const c = usePalette();
  return (
    <Pressable
      onPress={r.onPress ?? (() => router.push(r.go as never))}
      accessibilityRole="button"
      accessibilityLabel={`${r.title}${r.value ? ` ${r.value}` : ''}`}
      style={[styles.li, line && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
    >
      <IconTile icon={r.icon} size={28} />
      <Text kind="row" style={styles.grow} numberOfLines={1}>
        {r.title}
      </Text>
      {r.value ? (
        <Text kind="sub" color="inkSub" numberOfLines={1} style={styles.val}>
          {r.value}
        </Text>
      ) : null}
      {r.swatch ? <View style={[styles.sw, { backgroundColor: r.swatch }]} /> : null}
      <Text kind="sub" color="inkSub" aria-hidden>
        ›
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.xl, gap: space.m },
  head: { gap: 2 },
  back: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' },
  title: { minHeight: 34, textAlignVertical: 'center' },
  grow: { flex: 1, minWidth: 0 },
  me: { borderRadius: radius.l, padding: space.l, gap: space.m },
  meTop: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  dash: { flexDirection: 'row', gap: space.s },
  dashBox: { borderRadius: 10, paddingVertical: space.s, paddingHorizontal: space.m, gap: 2, minWidth: 0 },
  spark: { flexDirection: 'row', gap: 6, height: 22, alignItems: 'flex-end' },
  sparkCol: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  sparkBar: { borderRadius: 4 },
  ends: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -6 },
  list: { paddingVertical: 2, gap: 0 },
  li: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 46 },
  val: { maxWidth: '45%' },
  sw: { width: 12, height: 12, borderRadius: 6 },
  footer: { textAlign: 'center', marginTop: space.xs },
});
