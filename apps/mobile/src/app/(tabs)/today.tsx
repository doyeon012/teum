// 9 오늘 — 이슈 '오늘 화면 + 3초 기록'(마일스톤 5)에서 채운다. 지금은 빈 상태 한 장 + 이번 주 틈으로 가는 길.
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Empty, Text } from '@/components/ui';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

export default function TodayScreen() {
  const c = usePalette();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={styles.pad}>
        <Text kind="title">오늘</Text>
        <Empty
          title="오늘 화면은 챌린지와 같이 나와요"
          body="먼저 이번 주 틈을 보고, 챌린지를 정하면 여기에 오늘 할 일과 기록 버튼이 생겨요"
          action={{ label: '이번 주 틈 보기', onPress: () => router.navigate('/week') }}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl, gap: space.m },
});
