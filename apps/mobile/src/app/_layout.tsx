import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform } from 'react-native';

import { SessionProvider } from '@/lib/session';

// 웹은 lineBreakStrategyIOS 가 없어 "달라져/요"처럼 단어 중간에서 끊기고, RN 웹은 wordBreak 스타일을 버린다 → 전역 CSS 한 줄 (10-21 ego-lite 확인)
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = 'body { word-break: keep-all; overflow-wrap: anywhere; }';
  document.head.appendChild(style);
}

// 루트: 세션 Context 하나. 분기(로그인 / 나는? / 시간표 / 탭)는 index.tsx 가 세션 상태를 보고 한다.
export default function RootLayout() {
  return (
    <SessionProvider>
      <Stack screenOptions={{ headerShown: false }} />
      <StatusBar style="auto" />
    </SessionProvider>
  );
}
