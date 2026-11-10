import { Modal, Pressable as RNPressable, StyleSheet, View } from 'react-native';

import { Button } from './button';
import { Pressable } from './pressable';
import { Text } from './text';
import { radius, space } from '@/lib/theme';
import { useLook, usePalette } from '@/lib/use-palette';

export type DialogAction = {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'danger' | 'plain';
  disabled?: boolean;
  busy?: boolean;
};
type Props = { open: boolean; title: string; body?: string; actions: DialogAction[]; onClose: () => void };

// 가운데 확인 창(#145). 시트(아래에서 올라옴)는 고르기·입력, 이건 '정말?' 한 번만 묻는 곳(고치다 나가기 등).
// 버튼은 세로로 — 주(검정) → 위험(빨강 글자 = 되돌릴 수 없음, UI방향 v2) → 그냥(회색 글자).
// 바깥(어두운 곳) 누르기 · 뒤로 = onClose — 보통 '계속'(아무것도 안 함).
export function Dialog({ open, title, body, actions, onClose }: Props) {
  const c = usePalette();
  const k = useLook(); // 글자 · 모서리 · 간격(#156)
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.wrap}>
        <RNPressable style={styles.dim} onPress={onClose} accessibilityRole="button" accessibilityLabel="닫기" />
        <View style={[styles.box, { backgroundColor: c.surface, borderRadius: k.radiusCard }]} accessibilityViewIsModal>
          <Text kind="title2" style={styles.center} accessibilityRole="header">
            {title}
          </Text>
          {body ? (
            <Text kind="sub" color="inkSub" style={[styles.center, styles.body]}>
              {body}
            </Text>
          ) : null}
          <View style={styles.actions}>
            {actions.map((a) =>
              a.kind === 'primary' ? (
                <Button key={a.label} onPress={a.onPress} disabled={a.disabled} busy={a.busy}>
                  {a.label}
                </Button>
              ) : (
                <Pressable
                  key={a.label}
                  onPress={a.onPress}
                  disabled={a.disabled}
                  accessibilityRole="button"
                  style={[styles.plain, a.kind === 'danger' && { backgroundColor: c.soft }]}
                >
                  <Text kind="strong" color={a.kind === 'danger' ? 'danger' : 'inkSub'}>
                    {a.label}
                  </Text>
                </Pressable>
              ),
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.4)' },
  box: {
    width: '100%',
    maxWidth: 320,
    borderRadius: radius.l,
    paddingHorizontal: space.xl - 4,
    paddingTop: space.xl,
    paddingBottom: space.m,
    gap: space.xs,
  },
  center: { textAlign: 'center' },
  body: { marginBottom: space.m },
  actions: { gap: space.s },
  plain: { minHeight: 44, borderRadius: radius.m, alignItems: 'center', justifyContent: 'center' },
});
