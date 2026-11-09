import { Redirect, Stack } from 'expo-router';

import { useSession } from '@/lib/session';

// 안쪽 화면이 죽으면(#145) — 테마·세션 Context 안에서 그린다
export { CrashPage as ErrorBoundary } from '@/components/crash-page';

// 유형(2)·시간표(3) 공통: 로그아웃·만료·관리자가 막음이면 1번으로 — 화면마다 안 두고 여기 한 곳((tabs)/_layout 과 같은 규칙, 리뷰 10-25)
export default function OnboardingLayout() {
  const { status } = useSession();
  if (status === 'out') return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
