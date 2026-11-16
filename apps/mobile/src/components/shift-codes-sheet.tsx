// 교대 근무 코드(#31, 3번 '근무 코드') — D/E/N/OFF 처럼 코드마다 근무 시각과 근무 뒤 잠. 매주 근무표는 6번에서 이 코드로 탭.
// 처음이면 기본 넷을 깔아 둔다(사람마다 달라서 고친 뒤 저장). 근무표가 쓰던 코드를 빼면 서버가 지우지 않고 보관(지난 주 틈 그대로).
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Chip, Pressable, Sheet, Text, TimeStepper } from '@/components/ui';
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
      setErr(e instanceof ApiError ? e.message : '저장 실패');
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
          {dup || err ? (
            <Text kind="xs" accessibilityLiveRegion="polite">
              {dup ? '코드 중복' : err}
            </Text>
          ) : null}
          <Button onPress={() => void save()} busy={busy} disabled={dup || empty}>
            저장
          </Button>
        </View>
      }
    >
      <View>
        {list.map((x, i) => (
          <View
            key={x.id ?? `new-${i}`}
            style={i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}
          >
            <Pressable
              onPress={() => setOpen(open === i ? null : i)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open === i }}
              style={styles.row}
            >
              <Text kind="strong" style={styles.code}>
                {x.code || '?'}
              </Text>
              <Text kind="sub" color="inkSub" style={styles.grow} num numberOfLines={1}>
                {codeSummary(x)}
              </Text>
              <Text kind="sub" color="inkSub">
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
                  style={[styles.input, text.body, styles.inputSize, { color: c.ink, backgroundColor: c.soft }]}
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
                    <TimeStepper
                      label="근무 시작"
                      value={x.workStartMin}
                      onChange={(v) => set(i, { workStartMin: v })}
                    />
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
                          hint={x.sleepEndMin <= x.sleepStartMin ? '시작보다 뒤로' : undefined}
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
      </View>
      {list.length < 10 ? (
        <Button
          kind="text"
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
  footer: { gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 46 },
  code: { width: 40 },
  grow: { flex: 1 },
  edit: { gap: space.s, paddingBottom: space.m },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  inputSize: { fontSize: 16 }, // 16 미만이면 iOS 웹에서 확대(mobile-native)
  input: { borderRadius: radius.m, paddingHorizontal: space.m, height: 42, width: 120 },
});
