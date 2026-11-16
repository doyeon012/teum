import { StyleSheet, View } from 'react-native';

import { Button } from './button';
import { Card } from './card';
import { Text } from './text';
import { errorText } from '@/lib/error-text';
import { space } from '@/lib/theme';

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
  return <Empty title="서버 깨우는 중…" body="최대 1분 걸려요" />;
}

const styles = StyleSheet.create({
  card: { paddingVertical: space.xl },
  center: { alignItems: 'center', gap: space.s },
  body: { textAlign: 'center' },
  btn: { marginTop: space.xs },
});
