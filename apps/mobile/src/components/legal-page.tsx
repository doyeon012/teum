// 개인정보처리방침 · 이용약관 화면(11-16 출시 준비) — 로그인 전에도 열린다(그룹 묶음 밖 /privacy · /terms).
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader, Text } from '@/components/ui';
import type { LegalDoc } from '@/lib/legal';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

export function LegalPage({ doc }: { doc: LegalDoc }) {
  const c = usePalette();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <ScreenHeader title={doc.title} back={{ fallback: '/' }} />
        {doc.intro ? <Text kind="body">{doc.intro}</Text> : null}
        {doc.sections.map((s) => (
          <View key={s.h} style={styles.sec}>
            <Text kind="strong" accessibilityRole="header">
              {s.h}
            </Text>
            {s.p.map((line) => (
              <Text key={line} kind="sub" color="inkSub" selectable>
                {line}
              </Text>
            ))}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: {
    paddingHorizontal: space.l,
    paddingTop: space.m,
    paddingBottom: space.xl,
    gap: space.l,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  sec: { gap: space.xs },
});
