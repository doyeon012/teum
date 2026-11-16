// 시간표 여러 개(#32, 스토리보드 3번 '평소 ▾') — 목록 · 고르기 · 새로 만들기(지금 것 복사) · 기본으로 · 지우기.
// 기본 = 다음 주부터 쓰는 시간표(이번 주만 바꾸기는 6번 '이번 주 시간표'). 지워도 지난 주·이번 주는 그대로(서버가 보관만).
// 기본은 여기서 못 지운다 — 다른 걸 먼저 기본으로(서버도 409). 하나뿐인 시간표 지우기는 설정 18번.
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Pressable, Sheet, Text } from '@/components/ui';
import { ApiError, createTimetable, deleteTimetable, type Timetable, updateTimetable } from '@/lib/api';
import { radius, space, text } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

export function TimetableListSheet({
  timetables,
  currentId,
  onPick,
  onChanged,
  onClose,
}: {
  timetables: Timetable[];
  currentId: string | undefined;
  onPick: (id: string) => void; // 고치려고 고름
  onChanged: (pickId?: string) => void; // 목록이 바뀜(새로 만든 것을 바로 고르려면 id)
  onClose: () => void;
}) {
  const c = usePalette();
  const current = timetables.find((t) => t.id === currentId);
  const [name, setName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const trimmed = name.trim();
  const taken = timetables.some((t) => t.name === trimmed);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '오프라인');
    } finally {
      setBusy(false);
    }
  };
  const copy = () =>
    run(async () => {
      const blocks = (current?.blocks ?? []).map(({ weekday, startMin, endMin, kind, label }) => ({
        weekday,
        startMin,
        endMin,
        kind,
        label,
      }));
      const made = await createTimetable({ name: trimmed, blocks });
      setName('');
      onChanged(made.id);
    });
  const makeDefault = (id: string) =>
    run(async () => {
      await updateTimetable(id, { isDefault: true });
      onChanged();
    });
  const remove = (id: string) =>
    run(async () => {
      await deleteTimetable(id);
      setConfirmDelete(null);
      onChanged(id === currentId ? timetables.find((t) => t.isDefault)?.id : undefined);
    });

  return (
    <Sheet open onClose={onClose} title="내 시간표">
      <Text kind="xs" color="inkSub">
        기본 시간표는 다음 주부터 쓰여요
      </Text>
      <View>
        {timetables.map((t, i) => {
          const picked = t.id === currentId;
          const sub = [t.isDefault ? '기본' : null, picked ? '고치는 중' : null].filter(Boolean).join(' · ');
          return (
            <View key={t.id} style={i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>
              <View style={styles.row}>
                <Pressable
                  onPress={() => onPick(t.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: picked }}
                  accessibilityLabel={`${t.name}${t.isDefault ? ', 기본' : ''}${picked ? ', 지금 고치는 중' : ', 고치기'}`}
                  style={styles.name}
                >
                  <Text kind="strong" numberOfLines={1}>
                    {picked ? '✓ ' : ''}
                    {t.name}
                  </Text>
                  {sub ? (
                    <Text kind="xs" color="inkSub">
                      {sub}
                    </Text>
                  ) : null}
                </Pressable>
                {!t.isDefault && confirmDelete !== t.id ? (
                  <>
                    <Pressable
                      onPress={() => void makeDefault(t.id)}
                      disabled={busy}
                      accessibilityRole="button"
                      style={styles.act}
                    >
                      <Text kind="sub" color="inkSub">
                        기본으로
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setConfirmDelete(t.id)}
                      disabled={busy}
                      accessibilityRole="button"
                      style={styles.act}
                    >
                      <Text kind="sub" color="inkSub">
                        지우기
                      </Text>
                    </Pressable>
                  </>
                ) : null}
              </View>
              {!t.isDefault && confirmDelete === t.id ? (
                <View style={styles.confirm}>
                  <Text kind="xs" color="inkSub" style={styles.grow}>
                    다음 주부터 빠져요 · 지난 기록은 그대로
                  </Text>
                  <Pressable
                    onPress={() => setConfirmDelete(null)}
                    disabled={busy}
                    accessibilityRole="button"
                    style={styles.act}
                  >
                    <Text kind="sub" color="inkSub">
                      취소
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void remove(t.id)}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityState={{ busy }}
                    style={styles.act}
                  >
                    <Text kind="strong">{busy ? '지우는 중…' : '지우기'}</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      <View style={styles.field}>
        <Text kind="sub" color="inkSub" nativeID="tt-new-name">
          새로 만들기
        </Text>
        <View style={styles.newRow}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="예: 방학, 시험 기간"
            placeholderTextColor={c.inkSub}
            maxLength={20}
            autoComplete="off"
            autoCorrect={false}
            returnKeyType="done"
            accessibilityLabelledBy="tt-new-name"
            style={[styles.input, text.body, styles.inputSize, { color: c.ink, backgroundColor: c.soft }]}
          />
          <Button kind="secondary" onPress={() => void copy()} busy={busy} disabled={!trimmed || taken}>
            만들기
          </Button>
        </View>
        <Text kind="xs" color="inkSub">
          {taken ? '같은 이름 있음' : current ? `'${current.name}' 복사` : '빈 시간표'}
        </Text>
      </View>
      {err ? (
        <Text kind="xs" accessibilityLiveRegion="polite">
          {err}
        </Text>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 46 },
  name: { flex: 1, gap: 2, paddingVertical: space.s, minHeight: 44, justifyContent: 'center' },
  act: { minHeight: 44, paddingHorizontal: space.xs, justifyContent: 'center' },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingBottom: space.xs },
  grow: { flex: 1 },
  field: { gap: space.xs },
  newRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  inputSize: { fontSize: 16 }, // 16 미만이면 iOS 웹에서 확대(mobile-native)
  input: { flex: 1, minWidth: 0, borderRadius: radius.m, paddingHorizontal: space.m, height: 42 },
});
