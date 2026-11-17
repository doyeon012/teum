// 7 이번 주만 다른 일정(#30) — 매주 시간표는 그대로 두고 이 주에만 일이 생기거나(야근·약속) 비는(휴가) 시간을 넣는다.
// (11-12 도연 '바빠요 · 비어요 · 하루 종일 없애') 칸 = 요일 · 무슨 일(칩 + 직접 쓰기) · 시간(시각만).
// 바빠요/비어요(removes)는 따로 안 묻고 무슨 일로 정한다 — 휴가 · 쉬는 날 = 비어요(틈 늘어남), 나머지 = 바빠요(틈 줄어듦).
// 저장하면 서버가 그 주 틈을 다시 계산(weeks/gap.ts 하나)해서 돌려준다 — 이번 주 숫자·오늘 비는 시간·타임라인에 바로.
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { TimeRangePick } from '@/components/time-range-pick';
import { Button, Chip, Pressable, Section, Sheet, Text } from '@/components/ui';
import { ApiError, putWeekExceptions, type Week, type WeekException } from '@/lib/api';
import { radius, space, text } from '@/lib/theme';
import { addDaysIso } from '@/lib/review';
import { clock, DAY_NAMES } from '@/lib/timetable-draft';
import { usePalette } from '@/lib/use-palette';

const LABELS = ['야근', '약속', '여행', '병원', '휴가', '쉬는 날'];
const FREE = new Set(['휴가', '쉬는 날']); // 이 일이면 그 시간이 빈다(틈 늘어남)

const dayOf = (weekStart: string, date: string) =>
  Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${weekStart}T00:00:00Z`)) / 86_400_000);

export function WeekExceptionsSheet({
  weekStart,
  todayIdx,
  initial,
  onClose,
  onSaved,
}: {
  weekStart: string;
  todayIdx: number | null; // 처음 고른 요일 = 오늘(11-17 QA — 화요일에 열어도 지나간 월요일이 골라져 있었다)
  initial: WeekException[];
  onClose: () => void;
  onSaved: (w: Week) => void;
}) {
  const c = usePalette();
  const [list, setList] = useState<WeekException[]>(initial);
  const [day, setDay] = useState(todayIdx ?? 0);
  const [custom, setCustom] = useState(''); // 직접 쓴 이름(칩 대신)
  const [start, setStart] = useState(19 * 60);
  const [end, setEnd] = useState(22 * 60);
  const [label, setLabel] = useState('야근');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const name = custom.trim() || label;
  const removes = !custom.trim() && FREE.has(label);
  const s = start;
  const e = end;
  const bad = e <= s ? '끝은 시작보다 뒤로' : null;

  const same = (a: WeekException, b: WeekException) =>
    a.date === b.date &&
    a.startMin === b.startMin &&
    a.endMin === b.endMin &&
    a.label === b.label &&
    a.removes === b.removes;
  const changed = list.length !== initial.length || list.some((x, i) => !same(x, initial[i]!));
  const add = () => {
    if (bad) return;
    const x: WeekException = { date: addDaysIso(weekStart, day), startMin: s, endMin: e, label: name, removes };
    if (list.some((y) => same(x, y))) return; // 같은 것 두 번은 안 넣음
    setList((l) => [...l, x].sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin));
  };
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      onSaved(await putWeekExceptions(weekStart, list));
    } catch (er) {
      setErr(er instanceof ApiError ? er.message : '저장 실패');
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="이번 주만 다른 일정"
      footer={
        <View style={styles.footer}>
          {err ? (
            <Text kind="xs" accessibilityLiveRegion="polite">
              {err}
            </Text>
          ) : null}
          <Button small onPress={() => void save()} busy={busy} disabled={!changed}>
            저장
          </Button>
        </View>
      }
    >
      {/* 넣은 것 */}
      {list.length ? (
        <View>
          {list.map((x, i) => (
            <View
              key={`${x.date}-${x.startMin}-${i}`}
              style={[styles.item, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
            >
              <View style={styles.grow}>
                <Text kind="strong" num numberOfLines={1}>
                  {DAY_NAMES[dayOf(weekStart, x.date)]}{' '}
                  {x.startMin === 0 && x.endMin === 1440
                    ? '하루 종일'
                    : `${clock(x.startMin)}–${x.endMin === 1440 ? '24:00' : clock(x.endMin)}`}
                </Text>
                <Text kind="xs" color="inkSub" numberOfLines={1}>
                  {x.removes ? `${x.label} · 틈 늘어남` : x.label}
                </Text>
              </View>
              <Pressable
                onPress={() => setList((l) => l.filter((_, k) => k !== i))}
                accessibilityRole="button"
                accessibilityLabel={`${DAY_NAMES[dayOf(weekStart, x.date)]} ${x.label} 지우기`}
                style={styles.del}
              >
                <Text kind="sub" color="inkSub">
                  지우기
                </Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      {/* 더하기 */}
      <Section title="요일">
        <View style={styles.days}>
          {DAY_NAMES.map((d, i) => (
            <Chip
              key={d}
              label={d}
              on={day === i}
              onPress={() => setDay(i)}
              accessibilityLabel={`${d}요일`}
              style={styles.day}
            />
          ))}
        </View>
      </Section>
      <Section title="무슨 일">
        <View style={styles.row}>
          {LABELS.map((l) => (
            <Chip
              key={l}
              small
              label={l}
              on={!custom.trim() && label === l}
              onPress={() => {
                setLabel(l);
                setCustom('');
              }}
            />
          ))}
        </View>
        <TextInput
          value={custom}
          onChangeText={setCustom}
          placeholder="직접 쓰기"
          placeholderTextColor={c.inkSub}
          maxLength={20}
          autoComplete="off"
          autoCorrect={false}
          returnKeyType="done"
          accessibilityLabel="무슨 일 직접 쓰기"
          style={[
            styles.input,
            text.body,
            styles.inputSize,
            { borderColor: c.track, color: c.ink, backgroundColor: c.surface },
          ]}
        />
      </Section>
      <Section title="시간">
        {/* 시간표와 같은 시각 고르기(#165 2차) — 하루 안만(24:00 까지). '하루 종일' 칩은 뺌(11-12 도연) — 00:00–24:00 로 고르면 됨 */}
        <TimeRangePick
          start={start}
          end={end}
          until={1440}
          dayEnd
          onChange={(s2, e2) => {
            setStart(s2);
            setEnd(e2);
          }}
        />
      </Section>
      {bad ? (
        <Text kind="xs" accessibilityLiveRegion="polite">
          {bad}
        </Text>
      ) : null}
      <Button kind="secondary" small onPress={add} disabled={!!bad}>
        + 더하기
      </Button>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 46, paddingVertical: space.xs },
  grow: { flex: 1 },
  del: { minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginBottom: space.s },
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    minHeight: 44,
  },
  inputSize: { fontSize: 16 }, // 16 미만이면 iOS 웹에서 확대
  days: { flexDirection: 'row', gap: space.xs },
  day: { flex: 1, paddingHorizontal: 0, alignItems: 'center' },
});
