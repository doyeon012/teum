import { StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Pressable } from './pressable';
import { usePalette, useEdge } from '@/lib/use-palette';

// 탭 머리 오른쪽 '+'(11-12 도연 '+ 추가 대신 + 만') — 뒤로 버튼과 같은 동그란 36, 누르는 영역은 hitSlop 으로 44 이상.
// 챌린지 탭(새 챌린지) · 그룹 탭(새 그룹). 글자가 없으니 label 은 꼭.
export function AddButton({ onPress, label }: { onPress: () => void; label: string }) {
  const c = usePalette();
  const edge = useEdge();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={[styles.btn, edge]}
    >
      <Svg width={18} height={18} viewBox="0 0 20 20" fill="none">
        <Path d="M10 4v12M4 10h12" stroke={c.ink} strokeWidth={2.2} strokeLinecap="round" />
      </Svg>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
