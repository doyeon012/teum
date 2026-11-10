// 시작–끝 고르기(#164 시간표 v3) — −/+ 를 여러 번 누르던 스테퍼 대신: 큰 버튼 둘(시작 · 끝) → 누른 쪽 15분 칸이 가로로 펼침.
// 끝은 시작 뒤만(15분~12시간, 자정 넘으면 '다음 날'). 시작을 옮기면 길이는 그대로 끝도 따라 간다.
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Pressable, Text } from '@/components/ui';
import { radius, space } from '@/lib/theme';
import { clock, DAY } from '@/lib/timetable-draft';
import { minutesKo } from '@/lib/time';
import { endSlots, startSlots } from '@/lib/timetable-quick';
import { usePalette } from '@/lib/use-palette';

const CELL = 64;
const GAP = 6;

export function TimeRangePick({
  start,
  end,
  onChange,
}: {
  start: number; // 0~1439
  end: number; // 시작 뒤 분(DAY 넘으면 다음 날)
  onChange: (start: number, end: number) => void;
}) {
  const c = usePalette();
  const [open, setOpen] = useState<'s' | 'e' | null>(null);
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);
  const slots = open === 's' ? startSlots() : open === 'e' ? endSlots(start) : [];
  const cur = open === 's' ? start : end;

  // 펼칠 때 고른 칸이 가운데 오게
  useEffect(() => {
    if (!open) return;
    const i = Math.max(0, slots.indexOf(cur));
    const t = setTimeout(() => strip.current?.scrollTo({ x: Math.max(0, i * (CELL + GAP) - 120), animated: false }), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 펼친 순간에만
  }, [open]);

  const btn = (key: 's' | 'e', label: string, value: number) => {
    const on = open === key;
    return (
      <Pressable
        onPress={() => setOpen(on ? null : key)}
        accessibilityRole="button"
        accessibilityState={{ expanded: on }}
        accessibilityLabel={`${label} ${clock(value)}${value >= DAY ? ' 다음 날' : ''}, 바꾸기`}
        style={[styles.btn, { backgroundColor: c.soft, borderColor: on ? c.ink : 'transparent' }]}
      >
        <Text kind="xs" color="inkSub">
          {value >= DAY ? `${label} · 다음 날` : label}
        </Text>
        <Text kind="title2" num>
          {clock(value)}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {btn('s', '시작', start)}
        <Text kind="strong" color="inkSub" aria-hidden>
          –
        </Text>
        {btn('e', '끝', end)}
      </View>
      <Text kind="xs" color="inkSub" style={styles.len} num>
        {minutesKo(end - start)}
      </Text>
      {open ? (
        <ScrollView
          ref={strip}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.strip}
          keyboardShouldPersistTaps="handled"
        >
          {slots.map((m) => {
            const on = m === cur;
            const half = m % 60 !== 0;
            return (
              <Pressable
                key={m}
                onPress={() => (open === 's' ? onChange(m, m + (end - start)) : onChange(start, m))}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${clock(m)}${m >= DAY ? ' 다음 날' : ''}`}
                style={[styles.cell, { backgroundColor: on ? c.teum : c.soft }]}
              >
                <Text
                  kind={half ? 'xs' : 'sub'}
                  color={on ? 'onAccent' : half ? 'inkSub' : 'ink'}
                  num
                  style={styles.bold}
                >
                  {clock(m)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  btn: {
    flex: 1,
    minHeight: 56,
    borderRadius: radius.m,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  len: { textAlign: 'center' },
  strip: { gap: GAP, paddingVertical: 2 },
  cell: { width: CELL, height: 44, borderRadius: radius.m, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
});
