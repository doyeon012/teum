// 9번 기록 카드의 타이머 줄 — 꺼져 있으면 "▶ 타이머"("방금 끝"보다 작게), 켜져 있으면 "독서 12:34 진행 중 · 끝".
// 경과는 서버 시각 기준(lib/timer.ts). 1초마다 이 줄만 다시 그린다.
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable, Text } from '@/components/ui';
import type { Timer } from '@/lib/records';
import { elapsedMs, elapsedText } from '@/lib/timer';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

export function TimerRow({
  timer,
  offsetMs,
  canStart,
  busy,
  onStart,
  onStop,
}: {
  timer: Timer | null;
  offsetMs: number;
  canStart: boolean; // 고른 챌린지가 시간을 재는 것일 때만(횟수만·습관은 타이머 없음)
  busy: boolean;
  onStart: () => void;
  onStop: () => void; // 경과는 부르는 쪽이 누르는 순간 다시 잰다
}) {
  const c = usePalette();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!timer) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timer]);

  if (!timer) {
    if (!canStart) return null;
    return (
      <Pressable
        onPress={onStart}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="타이머 시작"
        style={styles.start}
      >
        <Text kind="sub" color="accent">
          ▶ 타이머
        </Text>
      </Pressable>
    );
  }
  const elapsed = elapsedMs(timer.startedAt, offsetMs, now);
  return (
    <View style={[styles.running, { backgroundColor: c.soft }]}>
      <Text kind="strong" style={styles.grow} numberOfLines={1}>
        {timer.challengeName}{' '}
        <Text kind="strong" color="accent" num>
          {elapsedText(elapsed)}
        </Text>{' '}
        <Text kind="sub" color="inkSub">
          진행 중
        </Text>
      </Text>
      <Pressable
        onPress={onStop}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`${timer.challengeName} 타이머 끝`}
        style={styles.stop}
      >
        <Text kind="strong" color="accent">
          끝
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  start: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: space.l },
  running: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    minHeight: 56,
    borderRadius: 12,
    paddingLeft: space.l,
    paddingRight: space.xs,
  },
  grow: { flex: 1 },
  stop: { minWidth: 56, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
