import { Redirect, Stack } from 'expo-router';

import { useSession } from '@/lib/session';

// 탭 위에 쌓이는 화면들(코드설계 3장). 로그아웃·만료·막힘이면 1번으로 — (tabs)·(onboarding) 과 같은 규칙.
export default function StackLayout() {
  const { status } = useSession();
  if (status === 'out') return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
