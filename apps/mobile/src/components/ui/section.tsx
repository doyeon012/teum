import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from './text';

// 토스식 칸: 상자·테두리 없이 바탕 위에 칸 이름(작게) + 목록 줄. 칸 사이는 여백만(11-07 도연 "상자들이 촌스러움")
export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? (
        <Text kind="sub" color="inkSub" style={styles.sectionTitle}>
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 0 },
  sectionTitle: { marginBottom: 2 },
});
