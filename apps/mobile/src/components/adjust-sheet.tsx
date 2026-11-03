// 11 목표 조정 제안(#33) — 실패하기 전에 현실에 맞춘다. 조정안은 서버가 /today 의 adjustment 로 준다(challenges/adjust.ts).
// 챌린지마다 켜고 끄기(줄어드는 것만 기본 켬) → 남은 틈 여유 미리보기(더하기만, lib/adjust.ts) → 그대로 / 이렇게 맞추기 / 쉬어갈래요.
// 그대로 = 그 주엔 다시 안 묻는다. 그룹 챌린지는 내 목표만 바뀌고 아무에게도 안 알린다.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Pressable, Sheet, Text } from '@/components/ui';
import { amount, headline, slackAfter, withRo, type Adjustment } from '@/lib/adjust';
import { ApiError, postAdjustment, putWeekRest } from '@/lib/api';
import { radius, space } from '@/lib/theme';
import { minutesKo } from '@/lib/time';
import { usePalette } from '@/lib/use-palette';

export function AdjustSheet({ adjustment: a, onClose, onDone }: { adjustment: Adjustment; onClose: () => void; onDone: (note: string) => void }) {
  const c = usePalette();
  const changing = a.items.filter((x) => x.to < x.from);
  const [on, setOn] = useState(() => new Set(changing.map((x) => x.challengeId)));
  const [busy, setBusy] = useState<'apply' | 'keep' | 'rest' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const slack = slackAfter(a, on);

  const run = async (kind: 'apply' | 'keep' | 'rest') => {
    if (busy) return;
    setBusy(kind);
    setErr(null);
    try {
      if (kind === 'apply') {
        await postAdjustment({ action: 'apply', targets: changing.filter((x) => on.has(x.challengeId)).map((x) => ({ challengeId: x.challengeId, target: x.to })) });
        onDone('목표를 맞췄어요');
      } else if (kind === 'keep') {
        await postAdjustment({ action: 'keep' });
        onDone('이번 주는 그대로 갈게요');
      } else {
        await putWeekRest('current', true);
        onDone('이번 주는 쉬어가요');
      }
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '연결되면 바꿀 수 있어요');
      setBusy(null);
    }
  };
  const toggle = (id: string) =>
    setOn((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Sheet
      open
      onClose={onClose}
      title={headline(a)}
      footer={
        <View style={styles.footer}>
          {err ? (
            <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
              {err}
            </Text>
          ) : null}
          <View style={styles.row}>
            <Button kind="secondary" style={styles.grow} onPress={() => void run('keep')} busy={busy === 'keep'} disabled={!!busy && busy !== 'keep'}>
              그대로 둘게요
            </Button>
            <Button style={styles.grow} onPress={() => void run('apply')} busy={busy === 'apply'} disabled={on.size === 0 || (!!busy && busy !== 'apply')}>
              이렇게 맞추기
            </Button>
          </View>
          <Button kind="text" onPress={() => void run('rest')} busy={busy === 'rest'} disabled={!!busy && busy !== 'rest'}>
            이번 주는 쉬어갈래요
          </Button>
        </View>
      }
    >
      <Text kind="sub" color="inkSub">
        미리 맞춰둘까요? 고른 것만 바뀌어요
      </Text>
      {a.items.map((x) => {
        const can = x.to < x.from;
        const picked = on.has(x.challengeId);
        return (
          <Pressable
            key={x.challengeId}
            onPress={can ? () => toggle(x.challengeId) : undefined}
            disabled={!can}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: can && picked, disabled: !can }}
            accessibilityLabel={`${x.name} ${can ? `${amount(x.measure, x.from)}에서 ${withRo(amount(x.measure, x.to))}` : `${amount(x.measure, x.from)} 그대로`}`}
            style={[styles.item, { borderColor: can && picked ? c.accent : c.line, backgroundColor: can && picked ? c.soft : 'transparent' }]}
          >
            <View style={styles.grow}>
              <Text kind="strong">{x.name}</Text>
              {x.isGroup ? (
                <Text kind="xs" color="inkSub">
                  그룹 챌린지 · 내 목표만 바뀌어요
                </Text>
              ) : null}
            </View>
            <Text kind="sub" num color={can && picked ? 'accent' : 'inkSub'}>
              {can ? `${amount(x.measure, x.from)} → ${amount(x.measure, x.to)}` : `${amount(x.measure, x.from)} 그대로`}
            </Text>
          </Pressable>
        );
      })}
      <View style={[styles.preview, { backgroundColor: c.soft }]}>
        <Text kind="sub" color="accent">
          남은 틈 {slack >= 0 ? '여유' : '모자람'}
        </Text>
        <Text kind="strong" color="accent" num>
          {minutesKo(Math.abs(slack))}
        </Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.s, paddingTop: space.s },
  row: { flexDirection: 'row', gap: space.s },
  grow: { flex: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.m, borderWidth: 1, borderRadius: radius.m, padding: space.m, minHeight: 44 },
  preview: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderRadius: radius.m, padding: space.m },
});
