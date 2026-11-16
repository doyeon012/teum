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

export function AdjustSheet({
  adjustment: a,
  onClose,
  onDone,
}: {
  adjustment: Adjustment;
  onClose: () => void;
  onDone: (note: string) => void;
}) {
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
        await postAdjustment({
          action: 'apply',
          targets: changing
            .filter((x) => on.has(x.challengeId))
            .map((x) => ({ challengeId: x.challengeId, target: x.to })),
        });
        onDone('목표 조정');
      } else if (kind === 'keep') {
        await postAdjustment({ action: 'keep' });
        onDone('목표 그대로');
      } else {
        await putWeekRest('current', true);
        onDone('이번 주는 쉬어가요');
      }
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '오프라인');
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
            <Text kind="xs" accessibilityLiveRegion="polite">
              {err}
            </Text>
          ) : null}
          <Button
            onPress={() => void run('apply')}
            busy={busy === 'apply'}
            disabled={on.size === 0 || (!!busy && busy !== 'apply')}
          >
            이렇게 맞추기
          </Button>
          <View style={styles.row}>
            <Button
              kind="text"
              style={styles.half}
              onPress={() => void run('keep')}
              busy={busy === 'keep'}
              disabled={!!busy && busy !== 'keep'}
            >
              그대로 두기
            </Button>
            <Button
              kind="text"
              style={styles.half}
              onPress={() => void run('rest')}
              busy={busy === 'rest'}
              disabled={!!busy && busy !== 'rest'}
            >
              이번 주 쉬어가기
            </Button>
          </View>
        </View>
      }
    >
      <View>
        {a.items.map((x, i) => {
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
              style={[styles.item, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
            >
              <View
                style={[
                  styles.check,
                  {
                    backgroundColor: can && picked ? c.accent : 'transparent',
                    borderColor: can ? (picked ? c.accent : c.track) : 'transparent',
                  },
                ]}
              >
                {can && picked ? (
                  <Text kind="xs" color="onAccent" aria-hidden>
                    ✓
                  </Text>
                ) : null}
              </View>
              <View style={styles.grow}>
                <Text kind="strong" numberOfLines={1}>
                  {x.name}
                </Text>
                {x.isGroup ? (
                  <Text kind="xs" color="inkSub">
                    그룹 · 내 목표만 변경
                  </Text>
                ) : null}
              </View>
              <Text kind="sub" num color={can && picked ? 'ink' : 'inkSub'}>
                {can
                  ? `${amount(x.measure, x.from)} → ${amount(x.measure, x.to)}`
                  : `${amount(x.measure, x.from)} 그대로`}
              </Text>
            </Pressable>
          );
        })}
        <View style={[styles.item, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
          <Text kind="sub" color="inkSub" style={styles.grow}>
            남은 틈 {slack >= 0 ? '여유' : '모자람'}
          </Text>
          <Text kind="strong" num>
            {minutesKo(Math.abs(slack))}
          </Text>
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.xs },
  row: { flexDirection: 'row' },
  half: { flex: 1, paddingHorizontal: space.xs },
  grow: { flex: 1, gap: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 46, paddingVertical: space.s },
  check: {
    width: 20,
    height: 20,
    borderRadius: radius.s,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
