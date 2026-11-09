import { type Href, router, useNavigation } from 'expo-router';

import { StatePage } from '@/components/ui';

// 없는 주소(#145). expo-router 기본(영어 'Unmatched Route' + 앱 경로 전체를 보여 주는 Sitemap 링크) 대신.
export default function NotFound() {
  // 첫 렌더 중엔 router.canGoBack() 을 못 부른다(imperative router 준비 전) — 화면의 navigation 으로 본다
  const canBack = useNavigation().canGoBack();
  return (
    <StatePage
      mark="?"
      title="이 주소엔 아무것도 없어요"
      body="링크가 잘못됐거나 지워진 페이지예요"
      primary={{ label: '홈으로', onPress: () => router.replace('/' as Href) }}
      secondary={canBack ? { label: '이전 화면', onPress: () => router.back() } : undefined}
    />
  );
}
