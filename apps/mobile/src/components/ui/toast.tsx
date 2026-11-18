import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { Pressable } from './pressable';
import { Text } from './text';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 기록 토스트(UI방향 10-21): "독서 15분 기록 · 되돌리기". 아래서 위 200ms / 사라짐 150ms, 5초 뒤 자동으로. 버튼 44.
// 화면 안에 absolute 로 둔다(라이브러리 없음). 부모가 message 를 null 로 바꾸면 사라진다.
export function Toast({
  message,
  nonce = null,
  action,
  onAction,
  action2,
  onAction2,
  onDismiss,
  ttlMs = 5000,
  bottom = space.l,
}: {
  message: string | null;
  nonce?: string | null; // 같은 문구가 연달아 와도 타이머를 다시 시작하게(기록 id 등)
  action?: string;
  onAction?: () => void;
  action2?: string; // 둘째 버튼(고치기)
  onAction2?: () => void;
  onDismiss: () => void;
  ttlMs?: number;
  bottom?: number; // 아래 버튼을 덮지 않게 위로 띄울 때(시간표 저장 버튼 위, #169)
}) {
  const c = usePalette();
  const [y] = useState(() => new Animated.Value(80)); // ref 를 렌더 중에 읽지 않게(react-hooks/refs)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!message) return;
    Animated.timing(y, { toValue: 0, duration: 200, useNativeDriver: true }).start();
    timer.current = setTimeout(onDismiss, ttlMs);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      y.setValue(80);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, nonce]);
  if (!message) return null;
  return (
    <Animated.View style={[styles.wrap, { bottom, transform: [{ translateY: y }] }]} pointerEvents="box-none">
      <View style={[styles.box, { backgroundColor: c.toastBg }]} accessibilityLiveRegion="polite">
        <Text kind="sub" color="toastInk" style={styles.msg}>
          {message}
        </Text>
        {/* 버튼은 글 오른쪽에 작은 글자로 — 둘이어도 한 줄(11-18 도연 '옮김 아래 버튼이 너무 커'). 누르는 영역은 hitSlop */}
        <View style={styles.actions}>
          {action && onAction ? (
            <Pressable
              onPress={onAction}
              accessibilityRole="button"
              accessibilityLabel={action}
              hitSlop={8}
              style={styles.btn}
            >
              <Text kind="sub" color="toastInk" style={styles.act}>
                {action}
              </Text>
            </Pressable>
          ) : null}
          {action2 && onAction2 ? (
            <Pressable
              onPress={onAction2}
              accessibilityRole="button"
              accessibilityLabel={action2}
              hitSlop={8}
              style={styles.btn}
            >
              <Text kind="sub" color="toastInk" style={styles.act}>
                {action2}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  act: { fontWeight: '700', textDecorationLine: 'underline' }, // 토스트 바탕(toastBg)과 accent 가 같은 색이라 버튼 글자가 안 보였음(#131 뒤, #147 에서 고침)
  wrap: { position: 'absolute', left: space.l, right: space.l },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    borderRadius: radius.m,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
    minHeight: 48,
  },
  msg: { flex: 1 },
  actions: { flexDirection: 'row', gap: space.m },
  btn: { minHeight: 32, justifyContent: 'center', alignItems: 'center' },
});
