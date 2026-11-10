import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { usePushRouting } from '@/lib/push';
import { SessionProvider } from '@/lib/session';
import { APP_MAX_WIDTH, colors, WEB_FONT } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';
import { ThemeProvider, useTheme } from '@/lib/theme-context';

// 웹 전역 설정. 앱이 output single 이라 +html.tsx 가 안 쓰여서 여기서 붙인다.
// - 줄바꿈: 웹은 lineBreakStrategyIOS 가 없어 "달라져/요"처럼 단어 중간에서 끊기고, RN 웹은 wordBreak 스타일을 버린다 (10-21 ego-lite)
// - 폰에서 웹 티 안 나게(이슈 '시간표 다듬기', mobile-native): 탭 번쩍임 끄기 · 화면 끝 튕김/당겨 새로고침 막기 ·
//   버튼 글자 선택·길게 누르기 메뉴 막기(본문 글자는 그대로 선택됨) · 탭 지연 없애기 · 노치까지 채우기(내용은 SafeAreaView 가 띄움) ·
//   상태바 색 = 화면 맨 위 배경(theme.ts bg). 확대 막기(user-scalable=no)는 접근성 때문에 안 한다.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = [
    'html { -webkit-tap-highlight-color: transparent; -webkit-text-size-adjust: 100%; }',
    'html, body { overscroll-behavior: none; }',
    'body { word-break: keep-all; overflow-wrap: anywhere; }',
    '[role="button"], button, a { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; }',
    `body, input, textarea { font-family: ${WEB_FONT}; }`,
    // 스크롤바 숨김(#165) — 앱처럼. 스크롤은 그대로(휠 · 손가락 · 키보드). 회색 막대가 카드 오른쪽을 덮던 것
    '* { scrollbar-width: none; } *::-webkit-scrollbar { display: none; }',
  ].join('\n');
  document.head.appendChild(style);
  // 글꼴(#131): Pretendard 가변 — public/fonts 에 직접 둔다(CSP font-src 'self'). 글자 묶음별로 쓰는 것만 받는다(dynamic subset, OFL)
  const font = document.createElement('link');
  font.rel = 'stylesheet';
  font.href = '/fonts/pretendard/pretendardvariable-dynamic-subset.css';
  document.head.appendChild(font);
  const viewport = document.querySelector('meta[name="viewport"]');
  if (viewport && !viewport.getAttribute('content')?.includes('viewport-fit')) {
    viewport.setAttribute('content', `${viewport.getAttribute('content')}, viewport-fit=cover`);
  }
  for (const scheme of ['light', 'dark'] as const) {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.media = `(prefers-color-scheme: ${scheme})`;
    meta.content = colors[scheme].bg;
    document.head.appendChild(meta);
  }
}

// 루트: 제스처 루트(없으면 제스처가 조용히 안 먹는다 — 시간표 그리드 드래그) + 테마 Context + 세션 Context.
// 분기(로그인 / 나는? / 시간표 / 탭)는 index.tsx 가 세션 상태를 보고 한다.
export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <ThemeProvider>
        <SessionProvider>
          <AppFrame>
            <Stack screenOptions={{ headerShown: false }} />
          </AppFrame>
          <ThemedStatusBar />
          <PushRouting />
        </SessionProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

// 넓은 화면(태블릿·PC 웹)에서도 폰 폭으로 가운데(#139) — 탭 바·고정 기록 줄까지 같이. 폰에선 그대로 꽉 참
function AppFrame({ children }: { children: ReactNode }) {
  const c = usePalette();
  return <View style={[styles.frame, { backgroundColor: c.bg }]}>{children}</View>;
}

// 알림을 눌러 열면 그 화면으로(#28, 앱만 — 웹은 빈 함수)
function PushRouting() {
  usePushRouting();
  return null;
}

// 상태바 글자색은 기기 설정이 아니라 고른 테마를 따른다(설정 18번)
function ThemedStatusBar() {
  return <StatusBar style={useTheme().scheme === 'dark' ? 'light' : 'dark'} />;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  frame: { flex: 1, width: '100%', maxWidth: APP_MAX_WIDTH, alignSelf: 'center' },
});
