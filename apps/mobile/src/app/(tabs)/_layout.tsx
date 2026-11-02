// 아래 탭 4개(스토리보드 18번 바닥줄): 오늘 / 이번 주 / 챌린지 / 설정. 아이콘 라이브러리 없이 글자 탭(가볍게, 10-24).
// 오늘(9번)·챌린지(12번)는 다음 이슈까지 빈 화면 한 장. 로그인·시간표 분기는 index.tsx 가 한다.
import { Redirect, Tabs } from 'expo-router';
import { useEffect, type ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable, Text } from '@/components/ui';
import { startSyncLoop } from '@/lib/records';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// bottom-tabs 패키지를 직접 깔지 않고 Tabs 의 tabBar 타입에서 꺼낸다
type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS = [
  { name: 'today', title: '오늘' },
  { name: 'week', title: '이번 주' },
  { name: 'challenges', title: '챌린지' },
  { name: 'settings', title: '설정' },
] as const;

export default function TabsLayout() {
  const { status } = useSession();
  // 기록 큐 올리기 — 앱이 앞으로 올 때·웹 online·큐가 남았으면 30초마다(#25)
  useEffect(() => startSyncLoop(), []);
  // 로그아웃·만료·관리자가 막음(api.ts → authLost) 이면 어느 탭에 있든 1번으로 — 탭마다 안 두고 여기 한 곳(리뷰 10-25)
  if (status === 'out') return <Redirect href="/" />;
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} />}>
      {TABS.map((t) => (
        <Tabs.Screen key={t.name} name={t.name} options={{ title: t.title }} />
      ))}
    </Tabs>
  );
}

// 탭 바: surface 바탕 + 위 1px line, 칸마다 44 이상, 켜진 탭은 accent 굵게. 노치 아래 안전 영역만큼 띄움.
function TabBar({ state, navigateToTab, insets }: TabBarProps) {
  const c = usePalette();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.line, paddingBottom: insets.bottom }]}
    >
      {state.routes.map((route, i) => {
        const on = state.index === i;
        const title = TABS.find((t) => t.name === route.name)?.title ?? route.name;
        return (
          <Pressable
            key={route.key}
            onPress={() => {
              if (!on) navigateToTab(route.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={title}
            style={styles.tab}
          >
            <Text kind={on ? 'strong' : 'body'} color={on ? 'accent' : 'inkSub'}>
              {title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', paddingVertical: space.s },
});
