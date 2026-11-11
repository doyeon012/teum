// 아래 탭 4개(11-08 #139 → 11-10 #163): 홈(지금 · 기록) / 이번 주(틈) / 챌린지(내 목표 목록) / 그룹(다른 사람). 탭마다 질문 하나.
// 설정은 탭이 아니라 홈 오른쪽 위 톱니 → (stack)/settings(아현 의견 · 자주 안 여는 건 탭 자리 안 줌).
// 기준 하나 — 내 목표·기록은 홈·이번 주, 남과 얽힌 건 그룹. 자주 여는 순서대로 왼쪽부터.
// 아이콘 라이브러리 없이 글자 탭(가볍게, 10-24). 로그인·시간표 분기는 index.tsx 가 한다.
import { Redirect, Tabs } from 'expo-router';
import { useEffect, type ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTourTarget } from '@/components/home-tour';
import { Pressable, Text } from '@/components/ui';
import { startSyncLoop } from '@/lib/records';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 안쪽 화면이 죽으면(#145) — 테마·세션 Context 안에서 그린다
export { CrashPage as ErrorBoundary } from '@/components/crash-page';

// bottom-tabs 패키지를 직접 깔지 않고 Tabs 의 tabBar 타입에서 꺼낸다
type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS = [
  { name: 'today', title: '홈' },
  { name: 'week', title: '이번 주' },
  { name: 'challenges', title: '챌린지' },
  { name: 'groups', title: '그룹' },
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
  const weekRef = useTourTarget('week'); // 첫 홈 둘러보기 4단계(#165)
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.line, paddingBottom: insets.bottom }]}
    >
      {state.routes.map((route, i) => {
        const on = state.index === i;
        const title = TABS.find((t) => t.name === route.name)?.title ?? route.name;
        return (
          <View
            key={route.key}
            ref={route.name === 'week' ? weekRef : undefined}
            collapsable={false}
            style={styles.tabBox}
          >
            <Pressable
              onPress={() => {
                if (!on) navigateToTab(route.key);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={title}
              style={styles.tab}
            >
              <Text kind={on ? 'strong' : 'sub'} color={on ? 'accent' : 'inkSub'}>
                {title}
              </Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tabBox: { flex: 1 },
  tab: { flex: 1, minHeight: 58, alignItems: 'center', justifyContent: 'center', paddingVertical: space.s }, // 탭 바는 줄이지 않는다 — 엄지 자리(11-07 #131 뒤 도연 "너무 낮음")
});
