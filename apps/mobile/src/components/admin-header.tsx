import { router, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Pressable, Text } from '@/components/ui';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

const TABS: { key: AdminTab; label: string; href: Href }[] = [
  { key: 'users', label: '사용자', href: '/admin/users' },
  { key: 'inquiries', label: '문의', href: '/admin/inquiries' },
  { key: 'logins', label: '로그인', href: '/admin/login-events' },
  { key: 'notifications', label: '알림', href: '/admin/notifications' },
];
export type AdminTab = 'users' | 'inquiries' | 'logins' | 'notifications';

// 관리자 화면 위 공통 머리: ‹ 설정 · 제목 · 탭 3개(10-26: 아래 탭 대신 위 탭 — 관리자는 한 명, 탭 묶음을 따로 둘 값이 없음).
// 알림(28, #29)도 같은 탭 줄. 탭 이동은 replace — 뒤로 가기가 설정으로 바로 가게.
export function AdminHeader({ tab, title, sub }: { tab: AdminTab; title: string; sub?: string }) {
  const c = usePalette();
  return (
    <View style={styles.head}>
      <Pressable
        onPress={() => router.replace('/settings')} // back() 이면 26번 줄에서 들어온 29번이 '설정' 대신 사용자 목록으로 감(리뷰 10-26)
        accessibilityRole="button"
        accessibilityLabel="설정으로"
        hitSlop={12}
        style={styles.back}
      >
        <Text kind="sub" color="accent">‹ 뒤로</Text>
      </Pressable>
      <View style={[styles.tabs, { borderBottomColor: c.line }]} accessibilityRole="tablist">
        {TABS.map((t) => {
          const on = t.key === tab;
          return (
            <Pressable
              key={t.key}
              onPress={() => (on ? undefined : router.replace(t.href))}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[styles.tab, on && { borderBottomColor: c.accent }]}
            >
              <Text kind={on ? 'strong' : 'body'} color={on ? 'ink' : 'inkSub'}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text kind="title">{title}</Text>
      {sub ? (
        <Text kind="sub" color="inkSub">
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: space.xs },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  tabs: { flexDirection: 'row', gap: space.l, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: space.s },
  tab: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
});
