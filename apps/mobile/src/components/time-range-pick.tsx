// 시각 고르기 하나(#164 시간표 v3 → #165 2차: 기록 고치기 · ⋯ 시각 넣어 기록 · 이번 주만 다른 일정도 이것).
// 큰 글자 '19:00 – 21:00'(11-18 시안 — 칸 이름 '시작 · 끝'과 가운데 '1시간' 줄은 뺌, 도연 '없어도 보면 알지') → 누른 쪽 10분 칸이 가로로.
// 처음부터 시작 칸 줄이 펼쳐져 있다(한 번 덜 누르게). 끝은 시작 뒤만(10분~maxLen, 자정 넘으면 '다음 날'). until 이 있으면 그 앞까지만(기록 = 지금, 이번 주만 = 24:00).
// 시작을 옮기면: 기본은 길이 그대로 끝도 따라 가고(시간표), keepEnd 면 끝은 그대로(기록 — 고치는 건 대개 '사실 6시에 시작했어').
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Pressable, Text } from '@/components/ui';
import { radius, space } from '@/lib/theme';
import { clock, DAY } from '@/lib/timetable-draft';
import { endSlots, startSlots } from '@/lib/timetable-quick';
import { usePalette } from '@/lib/use-palette';

const CELL = 58;
const GAP = 6;

// 끝 값 글자 — dayEnd 면 24:00 은 '다음 날'이 아니라 그날 끝
const endText = (v: number, dayEnd: boolean) => (dayEnd && v === DAY ? '24:00' : clock(v));
const nextDay = (v: number, dayEnd: boolean) => v > DAY || (v === DAY && !dayEnd);

// 큰 시각 글자 버튼 — 펼친 쪽은 글자색 + 포인트색 밑줄, 아닌 쪽은 회색
function ClockButton({
  text,
  on,
  label,
  note,
  onPress,
}: {
  text: string;
  on: boolean;
  label: string; // 스크린 리더용 '시작' · '끝'
  note?: string; // '다음 날'
  onPress: () => void;
}) {
  const c = usePalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: on }}
      accessibilityLabel={`${label} ${text}${note ? ` ${note}` : ''}, 바꾸기`}
      hitSlop={6}
      style={[styles.clock, { borderBottomColor: on ? c.teum : 'transparent' }]}
    >
      <Text num color={on ? 'ink' : 'inkSub'} style={styles.clockText}>
        {text}
      </Text>
      {note ? (
        <Text kind="xs" color="inkSub">
          {note}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function TimeRangePick({
  start,
  end,
  onChange,
  maxLen = 12 * 60,
  until,
  keepEnd = false,
  dayEnd = false,
}: {
  start: number; // 0~1439
  end: number; // 시작 뒤 분(DAY 넘으면 다음 날)
  onChange: (start: number, end: number) => void;
  maxLen?: number;
  until?: number; // 끝의 끝(시작 날 0시 기준 분)
  keepEnd?: boolean;
  dayEnd?: boolean; // 하루 안 일정 — 24:00 을 그날 끝으로 보인다
}) {
  const [open, setOpen] = useState<'s' | 'e' | null>('s');
  const slots = open === 's' ? startSlots(until) : open === 'e' ? endSlots(start, maxLen, until) : [];
  const nd = nextDay(end, dayEnd);

  const pick = (m: number) => {
    if (open === 'e') return onChange(start, m);
    const len = end - start;
    if (keepEnd && m < end && end - m <= maxLen) return onChange(m, end);
    const e = m + len;
    onChange(m, until !== undefined ? Math.min(e, until) : e);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <ClockButton
          text={clock(start)}
          on={open === 's'}
          label="시작"
          onPress={() => setOpen(open === 's' ? null : 's')}
        />
        <Text color="inkSub" style={styles.dash} aria-hidden>
          –
        </Text>
        <ClockButton
          text={endText(end, dayEnd)}
          on={open === 'e'}
          label="끝"
          note={nd ? '다음 날' : undefined}
          onPress={() => setOpen(open === 'e' ? null : 'e')}
        />
      </View>
      {open ? (
        <SlotStrip
          key={open}
          slots={slots}
          cur={open === 's' ? start : end}
          text={(m) => (open === 'e' ? endText(m, dayEnd) : clock(m))}
          a11y={(m) =>
            `${open === 'e' ? endText(m, dayEnd) : clock(m)}${open === 'e' && nextDay(m, dayEnd) ? ' 다음 날' : ''}`
          }
          onPick={pick}
        />
      ) : null}
    </View>
  );
}

// 시각 하나(횟수 기록의 끝 시각) — 같은 큰 글자 · 같은 10분 칸 줄. 하나뿐이라 칸 이름(label)은 왼쪽에 작게
export function TimePick({
  label,
  value,
  onChange,
  until = DAY,
}: {
  label: string;
  value: number; // 0~1439
  onChange: (v: number) => void;
  until?: number; // 이 시각 앞까지(칸에 안 맞으면 그 값을 끝 칸으로)
}) {
  const [open, setOpen] = useState(false);
  const base = startSlots(Math.min(until, DAY));
  const slots = until < DAY && !base.includes(until) ? [...base, until] : base;
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Text kind="sub" color="inkSub">
          {label}
        </Text>
        <ClockButton text={clock(value)} on={open} label={label} onPress={() => setOpen((v) => !v)} />
      </View>
      {open ? <SlotStrip slots={slots} cur={value} text={clock} a11y={clock} onPick={onChange} /> : null}
    </View>
  );
}

// 10분 칸 가로 줄 — 펼칠 때 · 고를 때 고른 칸(칸에 안 맞으면 바로 뒤 칸)이 가운데 오게
function SlotStrip({
  slots,
  cur,
  text,
  a11y,
  onPick,
}: {
  slots: number[];
  cur: number;
  text: (m: number) => string;
  a11y: (m: number) => string;
  onPick: (m: number) => void;
}) {
  const c = usePalette();
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);
  const first = useRef(true);
  // 펼친 순간엔 바로, 그 뒤 고를 때는 부드럽게 — 끝에 걸린 칸을 고르면 고른 칸이 반쯤 잘린 채 남던 것(11-17 QA)
  useEffect(() => {
    const at = slots.findIndex((m) => m >= cur);
    const i = at < 0 ? slots.length - 1 : at;
    const animated = !first.current;
    first.current = false;
    const t = setTimeout(() => strip.current?.scrollTo({ x: Math.max(0, i * (CELL + GAP) - 120), animated }), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 칸 목록은 펼친 동안 그대로(key 로 다시 만든다)
  }, [cur]);
  return (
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
            onPress={() => onPick(m)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={a11y(m)}
            style={[styles.cell, { backgroundColor: on ? c.teum : c.soft }]}
          >
            <Text kind="sub" color={on ? 'onAccent' : half ? 'inkSub' : 'ink'} num style={styles.bold}>
              {text(m)}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.m },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.m },
  clock: {
    borderBottomWidth: 2,
    paddingBottom: 2,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    minHeight: 44,
  },
  clockText: { fontSize: 30, lineHeight: 36, fontWeight: '800', letterSpacing: -0.5 },
  dash: { fontSize: 24, lineHeight: 36 },
  strip: { gap: GAP, paddingVertical: 2 },
  cell: { width: CELL, height: 40, borderRadius: radius.m, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
});
