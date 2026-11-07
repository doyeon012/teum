// 이번 주 시간표 바꾸기(#32) — 학기 중에 방학 시간표로 한 주만 같은. 이번 주 틈을 다시 계산한다(서버 weeks/gap.ts).
// 기본(다음 주부터 쓰는 것)은 그대로 — 기본을 바꾸려면 내 시간표(3번) 목록에서.
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Loading, Pressable, Sheet, Text } from '@/components/ui';
import { ApiError, getTimetables, putWeekTimetable } from '@/lib/api';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

export function WeekTimetableSheet({ currentId, onClose, onSaved }: { currentId: string; onClose: () => void; onSaved: () => void }) {
  const c = usePalette();
  const list = useApi((signal) => getTimetables(signal));
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const pick = async (id: string) => {
    if (busy || id === currentId) return;
    setBusy(id);
    setErr(null);
    try {
      await putWeekTimetable('current', id);
      onSaved();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '연결되면 바꿀 수 있어요');
      setBusy(null);
    }
  };

  return (
    <Sheet open onClose={onClose} title="이번 주 시간표">
      <Text kind="xs" color="inkSub">
        이번 주만 바뀌고 다음 주엔 기본으로 돌아가요
      </Text>
      {!list.data ? (
        <Loading error={list.error} onRetry={list.reload} />
      ) : (
        <View>
          {list.data.map((t, i) => {
            const on = t.id === currentId;
            return (
              <Pressable
                key={t.id}
                onPress={() => void pick(t.id)}
                disabled={!!busy}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, busy: busy === t.id }}
                accessibilityLabel={`${t.name}${t.isDefault ? ', 기본' : ''}`}
                style={[styles.item, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
              >
                <View style={styles.grow}>
                  <Text kind="strong" numberOfLines={1}>
                    {t.name}
                  </Text>
                  {t.isDefault ? (
                    <Text kind="xs" color="inkSub">
                      기본
                    </Text>
                  ) : null}
                </View>
                {busy === t.id ? (
                  <Text kind="xs" color="inkSub">
                    바꾸는 중…
                  </Text>
                ) : on ? (
                  <Text kind="strong" aria-hidden>
                    ✓
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      )}
      {err ? (
        <Text kind="xs" accessibilityLiveRegion="polite">
          {err}
        </Text>
      ) : null}
      <View style={styles.more}>
        <Button
          kind="text"
          onPress={() => {
            onClose();
            router.push('/timetable');
          }}
        >
          시간표 만들기·고치기
        </Button>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 46, paddingVertical: space.s },
  grow: { flex: 1, gap: 2 },
  more: { alignItems: 'center' },
});
