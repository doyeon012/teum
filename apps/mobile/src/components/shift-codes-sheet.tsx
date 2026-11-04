// 교대 근무 코드(#31, 3번 '근무 코드') — D/E/N/OFF 처럼 코드마다 근무 시각과 근무 뒤 잠. 매주 근무표는 6번에서 이 코드로 탭.
// 처음이면 기본 넷을 깔아 둔다(사람마다 달라서 고친 뒤 저장). 근무표가 쓰던 코드를 빼면 서버가 지우지 않고 보관(지난 주 틈 그대로).
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Chip, Pressable, Sheet, Text, TimeStepper, Warn } from '@/components/ui';
import { ApiError, putShiftCodes, type ShiftCode } from '@/lib/api';
import { type CodeDraft, codeSummary, DEFAULT_CODES } from '@/lib/shifts';
import { radius, space, text } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

export function ShiftCodesSheet({
  initial,
  onClose,
  onSaved,
}: {
  initial: ShiftCode[];
  onClose: () => void;
  onSaved: (codes: ShiftCode[]) => void;
}) {
  const c = usePalette();
  const [list, setList] = useState<CodeDraft[]>(() =>
    initial.length ? initial.map((x) => ({ ...x })) : DEFAULT_CODES.map((x) => ({ ...x })),
  );
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const names = list.map((x) => x.code.trim());
  const dup = names.some((n, i) => n && names.indexOf(n) !== i);
  const empty = names.some((n) => !n);

  const set = (i: number, patch: Partial<CodeDraft>) =>
    setList((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      onSaved(
        await putShiftCodes(list.map((x) => ({ ...x, code: x.code.trim(), sleepDayOffset: x.sleepDayOffset ? 1 : 0 }))),
      );
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '저장하지 못했어요');
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="근무 코드"
      footer={
        <View style={styles.footer}>
          {dup ? <Warn>같은 코드가 두 번 있어요</Warn> : null}
          {err ? <Warn>{err}</Warn> : null}
          <Button onPress={() => void save()} busy={busy} disabled={dup || empty}>
            저장
          </Button>
        </View>
      }
    >
      <Text kind="sub" color="inkSub">
        코드마다 근무 시간과 근무 뒤 잠을 넣어요. 매주 근무표는 이번 주 탭에서 요일마다 코드를 눌러 넣어요
      </Text>
      {list.map((x, i) => (
        <View key={x.id ?? `new-${i}`} style={[styles.item, { borderColor: open === i ? c.accent : c.line }]}>
          <Pressable
            onPress={() => setOpen(open === i ? null : i)}
            accessibilityRole="button"
            accessibilityState={{ expanded: open === i }}
            style={styles.row}
          >
            <Text kind="strong" style={styles.code}>
              {x.code || '?'}
            </Text>
            <Text kind="sub" color="inkSub" style={styles.grow} num>
              {codeSummary(x)}
            </Text>
            <Text kind="sub" color="accent">
              {open === i ? '접기' : '고치기'}
            </Text>
          </Pressable>
          {open === i ? (
            <View style={styles.edit}>
              <TextInput
                value={x.code}
                onChangeText={(t) => set(i, { code: t.slice(0, 4) })}
                maxLength={4}
                autoCapitalize="characters"
                accessibilityLabel="코드 이름"
                placeholder="예: D"
                placeholderTextColor={c.inkSub}
                style={[
                  styles.input,
                  text.body,
                  styles.inputSize,
                  { color: c.ink, backgroundColor: c.surface, borderColor: c.track },
                ]}
              />
              <View style={styles.chips}>
                <Chip
                  label="근무 있음"
                  on={x.workStartMin !== null}
                  onPress={() =>
                    set(i, { workStartMin: x.workStartMin ?? 9 * 60, workEndMin: x.workEndMin ?? 18 * 60 })
                  }
                />
                <Chip
                  label="쉬는 날"
                  on={x.workStartMin === null}
                  onPress={() =>
                    set(i, { workStartMin: null, workEndMin: null, sleepStartMin: null, sleepEndMin: null })
                  }
                />
              </View>
              {x.workStartMin !== null && x.workEndMin !== null ? (
                <>
                  <TimeStepper label="근무 시작" value={x.workStartMin} onChange={(v) => set(i, { workStartMin: v })} />
                  <TimeStepper
                    label="근무 끝"
                    value={x.workEndMin % 1440}
                    onChange={(v) => set(i, { workEndMin: v })}
                    hint={x.workEndMin <= x.workStartMin ? '다음 날 끝나요' : undefined}
                  />
                  <View style={styles.chips}>
                    <Chip
                      label="근무 뒤 잠 없음"
                      on={x.sleepStartMin === null}
                      onPress={() => set(i, { sleepStartMin: null, sleepEndMin: null, sleepDayOffset: 0 })}
                    />
                    <Chip
                      label="그날 잠"
                      on={x.sleepStartMin !== null && x.sleepDayOffset === 0}
                      onPress={() =>
                        set(i, {
                          sleepStartMin: x.sleepStartMin ?? 8 * 60,
                          sleepEndMin: x.sleepEndMin ?? 15 * 60,
                          sleepDayOffset: 0,
                        })
                      }
                    />
                    <Chip
                      label="다음 날 잠"
                      on={x.sleepStartMin !== null && x.sleepDayOffset === 1}
                      onPress={() =>
                        set(i, {
                          sleepStartMin: x.sleepStartMin ?? 8 * 60,
                          sleepEndMin: x.sleepEndMin ?? 15 * 60,
                          sleepDayOffset: 1,
                        })
                      }
                    />
                  </View>
                  {x.sleepStartMin !== null && x.sleepEndMin !== null ? (
                    <>
                      <TimeStepper
                        label="잠 시작"
                        value={x.sleepStartMin}
                        onChange={(v) => set(i, { sleepStartMin: v })}
                      />
                      <TimeStepper
                        label="잠 끝"
                        value={x.sleepEndMin % 1440}
                        onChange={(v) => set(i, { sleepEndMin: v === 0 ? 1440 : v })}
                        hint={
                          x.sleepEndMin <= x.sleepStartMin ? '잠은 하루 안에서 시작이 끝보다 앞이어야 해요' : undefined
                        }
                      />
                    </>
                  ) : null}
                </>
              ) : null}
              <Button kind="text" onPress={() => (setList((l) => l.filter((_, j) => j !== i)), setOpen(null))}>
                이 코드 빼기
              </Button>
            </View>
          ) : null}
        </View>
      ))}
      {list.length < 10 ? (
        <Button
          kind="secondary"
          onPress={() => {
            setList((l) => [
              ...l,
              {
                code: '',
                workStartMin: 9 * 60,
                workEndMin: 18 * 60,
                sleepStartMin: null,
                sleepEndMin: null,
                sleepDayOffset: 0,
              },
            ]);
            setOpen(list.length);
          }}
        >
          + 코드
        </Button>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.s, paddingTop: space.s },
  item: { borderWidth: 1, borderRadius: radius.m, paddingHorizontal: space.m, paddingVertical: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 44 },
  code: { width: 40 },
  grow: { flex: 1 },
  edit: { gap: space.s, paddingBottom: space.s },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  inputSize: { fontSize: 16 }, // 16 미만이면 iOS 웹에서 확대(mobile-native)
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    minHeight: 48,
    width: 120,
  },
});
