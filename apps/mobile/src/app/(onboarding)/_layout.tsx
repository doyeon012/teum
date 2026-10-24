import { Redirect, Stack } from 'expo-router';

import { useSession } from '@/lib/session';

// 유형(2)·시간표(3) 공통: 로그아웃·만료·관리자가 막음이면 1번으로 — 화면마다 안 두고 여기 한 곳((tabs)/_layout 과 같은 규칙, 리뷰 10-25)
export default function OnboardingLayout() {
  const { status } = useSession();
  if (status === 'out') return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
