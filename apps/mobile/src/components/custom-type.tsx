// 생활 유형 '직접 입력'(11-16 도연 '또 추가될 수 있지, 고를 수 없는 거야?') — 칩 'custom' 을 켜면 아래 한 칸. 20자(API customType).
import { StyleSheet, TextInput } from 'react-native';

import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

export const CUSTOM_MAX = 20;

export function CustomTypeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const c = usePalette();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder="예: 취준생"
      placeholderTextColor={c.inkSub}
      maxLength={CUSTOM_MAX}
      autoFocus
      autoComplete="off"
      autoCorrect={false}
      returnKeyType="done"
      accessibilityLabel="생활 유형 직접 입력"
      style={[styles.input, { borderColor: c.line, color: c.ink, backgroundColor: c.bg }]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    minHeight: 44,
    fontSize: 16, // 16 아래면 iOS 사파리가 확대
  },
});
