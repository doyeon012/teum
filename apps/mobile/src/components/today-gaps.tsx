// 9번 오늘 — 오늘 비는 구간(#96, 11-02 도연 QA "오늘의 시간표가 있어야 하는 거 아냐?").
// "07:30–08:40 출퇴근 · 20분 채움". 지금 구간은 강조, 지난 구간은 흐리게. 지금 시각은 서버 시각 기준(타이머와 같은 차이).
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { minutesKo } from '@/lib/time';
import { bundleKo, gapState, hhmm, kstNowMin, kstToday } from '@/lib/today-gaps';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

type Piece = { startMin: number; endMin: number; bundle: string; filledMinutes: number };

export function TodayGaps({ pieces, date, offsetMs }: { pieces: Piece[]; date: string; offsetMs: number }) {
  const c = usePalette();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000); // 1분마다 '지금' 다시
    return () => clearInterval(id);
  }, []);
  const nowMin = kstNowMin(now, offsetMs);
  const stale = kstToday(now, offsetMs) !== date; // 자정을 넘겼거나 어제 캐시

  return (
    <View style={styles.wrap}>
      <Text kind="sub" color="inkSub">
        오늘 비는 시간
      </Text>
      {stale ? (
        <Text kind="xs" color="inkSub">
          날짜가 바뀌었어요 · 화면을 다시 열면 오늘 구간이 나와요
        </Text>
      ) : pieces.length === 0 ? (
        <Text kind="xs" color="inkSub">
          오늘은 비는 시간이 없어요
        </Text>
      ) : (
        pieces.map((p) => {
          const state = gapState(p, nowMin);
          const label = bundleKo(p.bundle);
          return (
            <View
              key={p.startMin}
              accessible
              accessibilityLabel={`${hhmm(p.startMin)}부터 ${hhmm(p.endMin)}까지 ${label} ${state === 'now' ? '지금' : state === 'past' ? '지남' : ''}${p.filledMinutes > 0 ? ` ${minutesKo(p.filledMinutes)} 채움` : ''}`}
              style={[
                styles.row,
                state === 'now' && { backgroundColor: c.soft },
                state === 'past' && styles.past,
              ]}
            >
              <Text kind="strong" num color={state === 'now' ? 'accent' : 'ink'}>
                {hhmm(p.startMin)}–{hhmm(p.endMin)}
              </Text>
              <Text kind="xs" color="inkSub" num style={styles.grow}>
                {[label, minutesKo(p.endMin - p.startMin)].filter(Boolean).join(' · ')}
              </Text>
              {state === 'now' ? (
                <Text kind="xs" color="accent">
                  지금
                </Text>
              ) : null}
              {p.filledMinutes > 0 ? (
                <Text kind="xs" color="ok" num>
                  {minutesKo(p.filledMinutes)} 채움
                </Text>
              ) : null}
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 36, paddingHorizontal: space.m, borderRadius: 10 },
  past: { opacity: 0.45 },
  grow: { flex: 1 },
});
