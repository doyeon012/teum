import { type ReactNode } from 'react';
import { Modal, Pressable as RNPressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from './text';
import { radius, space } from '@/lib/theme';
import { useLook, usePalette } from '@/lib/use-palette';

// action 이 있으면 머리 = 취소 · 제목(가운데) · 글자 버튼(오른쪽, 포인트색) — iOS 시트처럼 아래 큰 버튼 대신(11-18 도연 '넣기 버튼 넘 커')
type Action = { label: string; onPress: () => void; disabled?: boolean };
type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  action?: Action;
};

// 바텀 시트 (UI방향 10-21). 첫 사용은 시간표 블록(#14). 움직임은 플랫폼 Modal 의 slide — 손으로 끌어 닫기는 기록(#20)에서 필요하면.
// 바깥(어두운 곳)을 누르거나 뒤로 가기 = 닫기. 안의 내용은 저장 버튼을 누를 때만 반영된다.
// 토스식(#133): 안은 상자 없이 칸 이름(sub·inkSub) + 얇은 선 줄 · 칩. 여백은 짧게 — 시트가 되도록 낮게.
export function Sheet({ open, onClose, title, children, footer, action }: Props) {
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
          {action ? (
            <View style={styles.headAction}>
              <RNPressable onPress={onClose} accessibilityRole="button" hitSlop={10} style={styles.side}>
                <Text kind="body" color="inkSub">
                  취소
                </Text>
              </RNPressable>
              <Text kind="title2" accessibilityRole="header" style={styles.center} numberOfLines={1}>
                {title}
              </Text>
              <RNPressable
                onPress={action.onPress}
                disabled={action.disabled}
                accessibilityRole="button"
                accessibilityState={{ disabled: !!action.disabled }}
                hitSlop={10}
                style={[styles.side, styles.right]}
              >
                <Text kind="strong" color={action.disabled ? 'inkSub' : 'teum'} style={styles.bold}>
                  {action.label}
                </Text>
              </RNPressable>
            </View>
          ) : (
            // 제목 + 닫기(11-12 도연 '취소 버튼이 없네') — 바깥 누르기 · 뒤로 가기를 모르는 사람도 닫을 수 있게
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
          )}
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
  headAction: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  side: { width: 72, minHeight: 44, justifyContent: 'center' },
  right: { alignItems: 'flex-end' },
  center: { flex: 1, textAlign: 'center' },
  bold: { fontWeight: '700' },
  grow: { flex: 1 },
  body: { gap: space.m, paddingBottom: space.xs },
});
