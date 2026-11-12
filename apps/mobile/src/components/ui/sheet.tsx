import { type ReactNode } from 'react';
import { Modal, Pressable as RNPressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from './text';
import { radius, space } from '@/lib/theme';
import { useLook, usePalette } from '@/lib/use-palette';

type Props = { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode };

// 바텀 시트 (UI방향 10-21). 첫 사용은 시간표 블록(#14). 움직임은 플랫폼 Modal 의 slide — 손으로 끌어 닫기는 기록(#20)에서 필요하면.
// 바깥(어두운 곳)을 누르거나 뒤로 가기 = 닫기. 안의 내용은 저장 버튼을 누를 때만 반영된다.
// 토스식(#133): 안은 상자 없이 칸 이름(sub·inkSub) + 얇은 선 줄 · 칩. 여백은 짧게 — 시트가 되도록 낮게.
export function Sheet({ open, onClose, title, children, footer }: Props) {
  const c = usePalette();
  const k = useLook(); // 글자 · 모서리 · 간격(#156)
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.wrap}>
        <RNPressable style={styles.dim} onPress={onClose} accessibilityRole="button" accessibilityLabel="닫기" />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: c.surface,
              paddingBottom: space.m + insets.bottom,
              borderTopLeftRadius: k.radiusCard,
              borderTopRightRadius: k.radiusCard,
            },
          ]}
          accessibilityViewIsModal
        >
          <View style={[styles.handle, { backgroundColor: c.track }]} />
          {/* 제목 + 닫기(11-12 도연 '취소 버튼이 없네') — 바깥 누르기 · 뒤로 가기를 모르는 사람도 닫을 수 있게 */}
          <View style={styles.head}>
            <Text kind="title2" accessibilityRole="header" style={styles.grow}>
              {title}
            </Text>
            <RNPressable onPress={onClose} accessibilityRole="button" accessibilityLabel="닫기" hitSlop={10}>
              <Text kind="strong" color="inkSub">
                닫기
              </Text>
            </RNPressable>
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'flex-end' },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    borderTopLeftRadius: radius.l,
    borderTopRightRadius: radius.l,
    paddingHorizontal: space.xl - 4,
    paddingTop: space.s,
    gap: space.m,
    maxHeight: '90%',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  handle: { width: 36, height: 4, borderRadius: radius.pill, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  grow: { flex: 1 },
  body: { gap: space.m, paddingBottom: space.xs },
});
