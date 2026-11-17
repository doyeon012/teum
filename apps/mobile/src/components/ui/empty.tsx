import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { Button } from './button';
import { Card } from './card';
import { Text } from './text';
import { errorText } from '@/lib/error-text';
import { breathe } from '@/lib/motion';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

type Props = { title: string; body?: string; action?: { label: string; onPress: () => void } };

// 빈 상태 = 다음에 할 일 하나. 재촉하지 않는다. 에러·로딩도 같은 틀.
export function Empty({ title, body, action }: Props) {
  return (
    <Card style={styles.card}>
      <View style={styles.center}>
        <Text kind="strong">{title}</Text>
        {body ? (
          <Text kind="sub" color="inkSub" style={styles.body}>
            {body}
          </Text>
        ) : null}
        {action ? (
          <Button kind="secondary" onPress={action.onPress} style={styles.btn}>
            {action.label}
          </Button>
        ) : null}
      </View>
    </Card>
  );
}

export function Loading({ error, onRetry }: { error?: Error | null; onRetry?: () => void }) {
  if (error) {
    // 원인별 문구(#145) — 인터넷 · 서버 · 권한 · 없음. 다시 해도 안 되는 것(403·404)엔 버튼을 안 단다
    const t = errorText(error);
    return (
      <Empty
        title={t.title}
        body={t.body}
        action={onRetry && t.retry ? { label: '다시 시도', onPress: onRetry } : undefined}
      />
    );
  }
  return <Skeleton />;
}

// 불러오는 동안 화면 자리(11-16 도연 '스켈레톤 같은 기본 처리') — 카드 모양 회색 칸 셋이 숨쉬듯. 글자는 3초 넘게 걸릴 때만
// (무료 서버가 잠들어 있으면 최대 1분). 줄인 움직임이면 멈춘 칸.
export function Skeleton() {
  const c = usePalette();
  const reduced = useReducedMotion();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(t);
  }, []);
  const bar = (w: `${number}%`, h: number) => <View style={[styles.bar, { width: w, height: h, backgroundColor: c.soft }]} />;
  return (
    <Animated.View style={[styles.skel, reduced ? null : breathe]} accessibilityRole="progressbar" accessibilityLabel="불러오는 중">
      <Card style={styles.skCard}>
        {bar('40%', 12)}
        {bar('60%', 28)}
        {bar('100%', 16)}
      </Card>
      <Card style={styles.skCard}>
        {bar('30%', 12)}
        {bar('100%', 14)}
        {bar('100%', 14)}
        {bar('70%', 14)}
      </Card>
      {slow ? (
        <Text kind="xs" color="inkSub" style={styles.body}>
          서버 깨우는 중 · 최대 1분
        </Text>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: space.xl },
  center: { alignItems: 'center', gap: space.s },
  body: { textAlign: 'center' },
  btn: { marginTop: space.xs },
  skel: { gap: space.m },
  skCard: { gap: space.m, paddingVertical: space.l },
  bar: { borderRadius: radius.m },
});
