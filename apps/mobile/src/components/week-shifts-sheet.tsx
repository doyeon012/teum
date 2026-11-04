// 이번 주 근무표(#31, 7번 '이번 주 근무표') — 요일마다 눌러서 코드를 돌린다(D → E → N → OFF → 비움). 1분이면 끝.
// 저장하면 서버가 근무·근무 뒤 잠을 바쁜 시간으로 넣어 이번 주 틈을 다시 계산(weeks/shifts.ts). 비운 날은 시간표대로.
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Loading, Pressable, Sheet, Text, Warn } from '@/components/ui';
import { ApiError, getShiftCodes, putWeekShifts, type Week } from '@/lib/api';
import { addDaysIso } from '@/lib/review';
import { codeSummary, nextCode } from '@/lib/shifts';
import { DAY_NAMES } from '@/lib/timetable-draft';
import { radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

export function WeekShiftsSheet({
  week,
  onClose,
  onSaved,
}: {
  week: Week;
  onClose: () => void;
  onSaved: (w: Week) => void;
}) {
  const c = usePalette();
  const codes = useApi((signal) => getShiftCodes(signal));
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => addDaysIso(week.weekStart, d));
  const [byDate, setByDate] = useState<Record<string, string | null>>(() =>
    Object.fromEntries(days.map((d) => [d, week.shifts.find((s) => s.date === d)?.codeId ?? null])),
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const list = codes.data ?? [];
  const ids = list.map((x) => x.id);
  const nameOf = (id: string | null) =>
    id ? (list.find((x) => x.id === id)?.code ?? week.shifts.find((s) => s.codeId === id)?.code ?? '?') : '—';
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const shifts = days.flatMap((d) => (byDate[d] ? [{ date: d, codeId: byDate[d] as string }] : []));
      onSaved(await putWeekShifts('current', shifts));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '저장하지 못했어요');
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="이번 주 근무표"
      footer={
        list.length ? (
          <View style={styles.footer}>
            {err ? <Warn>{err}</Warn> : null}
            <Button onPress={() => void save()} busy={busy}>
              저장 · 이번 주 틈 다시 계산
            </Button>
          </View>
        ) : undefined
      }
    >
      {!codes.data ? (
        <Loading error={codes.error} onRetry={codes.reload} />
      ) : list.length === 0 ? (
        <View style={styles.empty}>
          <Text kind="sub" color="inkSub">
            먼저 근무 코드(D·E·N·OFF)를 만들어요
          </Text>
          <Button
            kind="secondary"
            onPress={() => {
              onClose();
              router.push('/timetable');
            }}
          >
            근무 코드 만들러 가기
          </Button>
        </View>
      ) : (
        <>
          <Text kind="sub" color="inkSub">
            요일을 누를 때마다 코드가 바뀌어요. 비운 날은 시간표대로예요
          </Text>
          <View style={styles.week}>
            {days.map((d, i) => {
              const cur = byDate[d];
              return (
                <Pressable
                  key={d}
                  onPress={() =>
                    setByDate((m) => ({
                      ...m,
                      [d]: nextCode(ids, cur && ids.includes(cur) ? cur : cur ? 'gone' : null),
                    }))
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`${DAY_NAMES[i]}요일 ${cur ? nameOf(cur) : '비움'}, 눌러서 바꾸기`}
                  style={[
                    styles.day,
                    { borderColor: cur ? c.accent : c.line, backgroundColor: cur ? c.soft : 'transparent' },
                  ]}
                >
                  <Text kind="xs" color="inkSub">
                    {DAY_NAMES[i]}
                  </Text>
                  <Text kind="strong" color={cur ? 'accent' : 'inkSub'}>
                    {nameOf(cur)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.legend}>
            {list.map((x) => (
              <Text key={x.id} kind="xs" color="inkSub" num>
                {x.code} {codeSummary(x)}
              </Text>
            ))}
          </View>
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.s, paddingTop: space.s },
  empty: { gap: space.s },
  week: { flexDirection: 'row', gap: space.xs },
  day: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radius.m,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 56,
    gap: 2,
  },
  legend: { gap: 2 },
});
