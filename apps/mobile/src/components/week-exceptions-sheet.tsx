// 7 이번 주만 다른 일정(#30) — 매주 시간표는 그대로 두고 이 주에만 바빠요(야근·여행)/비어요(휴가)를 넣는다.
// 저장하면 서버가 그 주 틈을 다시 계산(weeks/gap.ts 하나)해서 돌려준다 — 이번 주 숫자·오늘 비는 시간·타임라인에 바로.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Chip, Pressable, Sheet, Text, TimeStepper, Warn } from '@/components/ui';
import { ApiError, putWeekExceptions, type Week, type WeekException } from '@/lib/api';
import { space } from '@/lib/theme';
import { addDaysIso } from '@/lib/review';
import { clock, DAY_NAMES } from '@/lib/timetable-draft';
import { usePalette } from '@/lib/use-palette';

const LABELS = ['야근', '여행', '휴가', '약속', '병원', '기타'];

const dayOf = (weekStart: string, date: string) =>
  Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${weekStart}T00:00:00Z`)) / 86_400_000);

export function WeekExceptionsSheet({
  weekStart,
  initial,
  onClose,
  onSaved,
}: {
  weekStart: string;
  initial: WeekException[];
  onClose: () => void;
  onSaved: (w: Week) => void;
}) {
  const c = usePalette();
  const [list, setList] = useState<WeekException[]>(initial);
  const [day, setDay] = useState(0);
  const [removes, setRemoves] = useState(false);
  const [allDay, setAllDay] = useState(false);
  const [start, setStart] = useState(19 * 60);
  const [end, setEnd] = useState(22 * 60);
  const [label, setLabel] = useState('야근');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const s = allDay ? 0 : start;
  const e = allDay ? 1440 : end;
  const bad = e <= s ? '끝은 시작보다 뒤여야 해요' : null;

  const same = (a: WeekException, b: WeekException) =>
    a.date === b.date && a.startMin === b.startMin && a.endMin === b.endMin && a.label === b.label && a.removes === b.removes;
  const changed = list.length !== initial.length || list.some((x, i) => !same(x, initial[i]!));
  const add = () => {
    if (bad) return;
    const x: WeekException = { date: addDaysIso(weekStart, day), startMin: s, endMin: e, label, removes };
    if (list.some((y) => same(x, y))) return; // 같은 것 두 번은 안 넣음
    setList((l) => [...l, x].sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin));
  };
  // 바빠요/비어요를 바꾸면 이름도 어울리게(야근 · 비어요 같은 조합이 쉽게 생겨서, 리뷰 11-02)
  const pickRemoves = (v: boolean) => {
    setRemoves(v);
    setLabel((l) => (v && l === '야근' ? '휴가' : !v && l === '휴가' ? '야근' : l));
  };
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      onSaved(await putWeekExceptions(weekStart, list));
    } catch (er) {
      setErr(er instanceof ApiError ? er.message : '저장하지 못했어요');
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
          {err ? <Warn>{err}</Warn> : null}
          <Button onPress={() => void save()} busy={busy} disabled={!changed}>
            저장 · 이번 주 틈 다시 계산
          </Button>
        </View>
      }
    >
      <Text kind="xs" color="inkSub">
        매주 시간표는 그대로예요. 이 주에만 바빠지거나(야근·여행) 비는(휴가 — 근무·수업 같은 고정 일정이 빠짐) 시간을 넣어요
      </Text>

      {/* 넣은 것 */}
      {list.length ? (
        list.map((x, i) => (
          <View key={`${x.date}-${x.startMin}-${i}`} style={[styles.item, { borderColor: c.line }]}>
            <Text kind="sub" num style={styles.grow}>
              {DAY_NAMES[dayOf(weekStart, x.date)]} {x.startMin === 0 && x.endMin === 1440 ? '하루 종일' : `${clock(x.startMin)}–${x.endMin === 1440 ? '24:00' : clock(x.endMin)}`} ·{' '}
              {x.label} · {x.removes ? '비어요' : '바빠요'}
            </Text>
            <Pressable
              onPress={() => setList((l) => l.filter((_, k) => k !== i))}
              accessibilityRole="button"
              accessibilityLabel={`${DAY_NAMES[dayOf(weekStart, x.date)]} ${x.label} 지우기`}
              style={styles.del}
            >
              <Text kind="xs" color="accent">
                지우기
              </Text>
            </Pressable>
          </View>
        ))
      ) : (
        <Text kind="xs" color="inkSub">
          아직 없어요
        </Text>
      )}

      {/* 더하기 */}
      <Text kind="strong">더하기</Text>
      <View style={styles.row}>
        {DAY_NAMES.map((d, i) => (
          <Chip key={d} label={d} on={day === i} onPress={() => setDay(i)} accessibilityLabel={`${d}요일`} style={styles.day} />
        ))}
      </View>
      <View style={styles.row}>
        <Chip label="바빠요" on={!removes} onPress={() => pickRemoves(false)} />
        <Chip label="비어요" on={removes} onPress={() => pickRemoves(true)} />
        <Chip label="하루 종일" on={allDay} onPress={() => setAllDay((v) => !v)} />
      </View>
      {!allDay ? (
        <>
          <TimeStepper label="시작" value={start} onChange={setStart} />
          <TimeStepper label="끝" value={end} onChange={setEnd} />
        </>
      ) : null}
      <View style={styles.row}>
        {LABELS.map((l) => (
          <Chip key={l} label={l} on={label === l} onPress={() => setLabel(l)} />
        ))}
      </View>
      {bad ? <Warn>{bad}</Warn> : null}
      <Button kind="secondary" onPress={add} disabled={!!bad}>
        목록에 더하기
      </Button>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.s },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.s, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 44 },
  grow: { flex: 1 },
  del: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  day: { flex: 1, paddingHorizontal: 0, alignItems: 'center' },
});
