import { type ErrorBoundaryProps, type Href, router } from 'expo-router';

import { StatePage } from '@/components/ui';

// 앱 오류(#145) — 화면 코드가 죽었을 때. (tabs)·(stack)·(onboarding) _layout 이 ErrorBoundary 로 내보낸다(테마·세션 Context 안쪽).
// 기록은 큐(lib/records.ts)에 있어 지워지지 않는다. 오류 코드는 화면에 안 보이고 콘솔에만.
export function CrashPage({ error, retry }: ErrorBoundaryProps) {
  console.error('[틈] 화면 오류', error);
  return (
    <StatePage
      mark="!"
      title="이 화면을 못 열었어요"
      body="앱 안에서 오류가 났어요. 남긴 기록은 지워지지 않았어요"
      primary={{ label: '다시 열기', onPress: () => void retry() }}
      secondary={{ label: '홈으로', onPress: () => router.replace('/' as Href) }}
      footer={{ label: '계속되면 문의하기 ›', onPress: () => router.push('/inquiry' as Href) }}
    />
  );
}
