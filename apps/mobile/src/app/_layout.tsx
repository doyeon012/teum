import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { SessionProvider } from '@/lib/session';

// 루트: 세션 Context 하나. 분기(로그인 / 나는? / 시간표 / 탭)는 index.tsx 가 세션 상태를 보고 한다.
export default function RootLayout() {
  return (
    <SessionProvider>
      <Stack screenOptions={{ headerShown: false }} />
      <StatusBar style="auto" />
    </SessionProvider>
  );
}
