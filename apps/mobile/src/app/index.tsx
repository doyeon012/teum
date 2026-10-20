import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiBaseUrl, getHealth, type Health } from '@/lib/api';
import { fontSize, radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 뼈대 확인용 첫 화면: 앱 → api → (DB) 가 이어지는지만 보여준다. 9번 오늘 화면은 #20.
export default function Index() {
  const c = usePalette();
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    getHealth(ac.signal)
      .then(setHealth)
      .catch((e: unknown) => {
        if (!ac.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      });
    return () => ac.abort();
  }, []);

  const status = health ? `연결됨 · ${health.version}` : error ? `연결 안 됨 · ${error}` : '서버 깨우는 중…';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <Text style={[styles.title, { color: c.ink }]}>틈</Text>
        <Text style={[styles.body, { color: c.inkSub }]}>내 틈에 맞춰 하는 챌린지</Text>
      </View>
      <View style={[styles.card, { backgroundColor: c.surface }]}>
        <Text style={[styles.label, { color: c.inkSub }]}>API</Text>
        <Text style={[styles.body, { color: health ? c.ok : c.ink }]}>{status}</Text>
        <Text style={[styles.label, { color: c.inkSub }]}>{apiBaseUrl}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: space.xl - 4, paddingTop: space.xl, gap: space.m },
  card: { borderRadius: radius.l, padding: space.l, gap: space.s },
  title: { fontSize: fontSize.hero, fontWeight: '800' },
  body: { fontSize: fontSize.body, lineHeight: fontSize.body * 1.5 },
  label: { fontSize: fontSize.xs },
});
