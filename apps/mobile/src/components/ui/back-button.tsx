import { router, type Href } from 'expo-router';
import { StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Pressable } from './pressable';
import { usePalette, useEdge } from '@/lib/use-palette';

// 뒤로(#165, 11-10 도연 '느낌이 안 맞아') — 글자 링크 '‹ 뒤로' 대신 시안 v4 의 동그란 버튼(36, 카드 바탕 + 선 꺾쇠).
// 자리는 화면 맨 위 왼쪽, 제목은 그 아래 그대로. 누르는 영역은 hitSlop 으로 44 이상.
// 기본 동작 = 뒤가 있으면 back, 없으면(새로고침으로 바로 연 화면) fallback 으로.
export function BackButton({
  fallback,
  onPress,
  label = '뒤로',
  inline,
}: {
  fallback?: Href;
  onPress?: () => void;
  label?: string;
  inline?: boolean; // ScreenHeader 안(제목과 한 줄) — 아래 여백 없음
}) {
  const c = usePalette();
  const edge = useEdge();
  const go = onPress ?? (() => (router.canGoBack() || !fallback ? router.back() : router.replace(fallback)));
  return (
    <Pressable
      onPress={go}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={[styles.btn, edge, inline && styles.inline]}
    >
      <Svg width={18} height={18} viewBox="0 0 20 20" fill="none">
        <Path d="M12.5 4.5 7 10l5.5 5.5" stroke={c.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginBottom: 10, // 아래 제목과 붙지 않게(11-12 도연)
  },
  inline: { marginBottom: 0, alignSelf: 'center' },
});
