// ⋯ '시각 넣어 기록'(#165 2차) — 바깥 +15 · +30 과 겹치지 않게 길이 버튼 대신 시작–끝을 직접.
// 처음 값 = 예전 '방금 끝'(끝 = 지금, 길이 = 서버 추정)이라 그대로 '기록'만 눌러도 같다. 시각 고르기는 10번 · 시간표와 같은 것.
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { dayLabel, kstDateOf, midnight, minOf, recordDays } from '@/components/record-edit-sheet';
import { TimeRangePick } from '@/components/time-range-pick';
import { Button, Chip, Section, Sheet, Text } from '@/components/ui';
import { type TodayChallenge } from '@/lib/records';
import { space } from '@/lib/theme';

export function RecordAtSheet({
  challenge,
  today,
  weekStart,
  busy,
  onClose,
  onSave,
}: {
  challenge: TodayChallenge;
  today: string; // KST 오늘
  weekStart: string;
  busy: boolean;
  onClose: () => void;
  onSave: (startedAt: string, endedAt: string) => void;
}) {
  const [openedAt] = useState(() => Date.now()); // 연 시각(렌더 중 Date.now() 금지)
  const [endMs, setEndMs] = useState(() => Math.floor(openedAt / 60_000) * 60_000);
  const [startMs, setStartMs] = useState(() => endMs - Math.max(challenge.estimateMinutes || 30, 1) * 60_000);
  const date = kstDateOf(startMs);
  const len = Math.round((endMs - startMs) / 60_000);
  const future = endMs > openedAt + 2 * 60_000;
  const moveTo = (d: string) => {
    const delta = midnight(d) - midnight(date);
    setStartMs((v) => v + delta);
    setEndMs((v) => v + delta);
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={challenge.name}
      footer={
        <Button
          onPress={() => onSave(new Date(startMs).toISOString(), new Date(endMs).toISOString())}
          busy={busy}
          disabled={future || len <= 0}
        >
          기록
        </Button>
      }
    >
      <Section title="날">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
          {recordDays(today, weekStart).map((d) => (
            <Chip key={d} label={dayLabel(d, today)} on={date === d} onPress={() => moveTo(d)} />
          ))}
        </ScrollView>
      </Section>
      <TimeRangePick
        start={minOf(startMs, date)}
        end={minOf(startMs, date) + len}
        maxLen={24 * 60}
        until={Math.floor((openedAt - midnight(date)) / 60_000)}
        keepEnd
        onChange={(s, e) => {
          setStartMs(midnight(date) + s * 60_000);
          setEndMs(midnight(date) + e * 60_000);
        }}
      />
      {future ? (
        <Text kind="xs" accessibilityLiveRegion="polite">
          끝 시각은 지금보다 뒤로 옮길 수 없어요
        </Text>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  days: { flexDirection: 'row', gap: space.xs },
});
