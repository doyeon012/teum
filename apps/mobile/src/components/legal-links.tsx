// 약관 · 개인정보처리방침 링크 한 줄(11-16) — 로그인 버튼 아래(가입 고지)와 설정 맨 아래.
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Pressable, Text } from '@/components/ui';
import { space } from '@/lib/theme';

export function LegalLinks({ signup }: { signup?: boolean }) {
  return (
    <View style={styles.wrap}>
      {signup ? (
        <Text kind="xs" color="inkSub" style={styles.center}>
          가입 시 아래에 동의 · 만 14세 이상
        </Text>
      ) : null}
      <View style={styles.row}>
        <Pressable onPress={() => router.push('/terms')} accessibilityRole="link" hitSlop={14}>
          <Text kind="xs" color="inkSub" style={styles.link}>
            이용약관
          </Text>
        </Pressable>
        <Pressable onPress={() => router.push('/privacy')} accessibilityRole="link" hitSlop={14}>
          <Text kind="xs" color="inkSub" style={styles.link}>
            개인정보처리방침
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs, alignItems: 'center' },
  row: { flexDirection: 'row', gap: space.l },
  center: { textAlign: 'center' },
  link: { textDecorationLine: 'underline' },
});
