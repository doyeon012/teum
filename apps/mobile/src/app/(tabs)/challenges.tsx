// 12 챌린지 탭 — 이슈 '챌린지 만들기 — 혼자'·'이번 주 챌린지 정하기'(마일스톤 5)에서 채운다. 지금은 빈 상태 한 장.
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Empty, Text } from '@/components/ui';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

export default function ChallengesScreen() {
  const c = usePalette();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={styles.pad}>
        <Text kind="title">챌린지</Text>
        <Empty title="아직 정한 챌린지가 없어요" body="이번 주 틈 중 얼마를 쓸지 정하는 화면이 다음에 들어와요" />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl, gap: space.m },
});
