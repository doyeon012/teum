// 계획 넣기 시트(#207, 12-04 시안 2) — 시간표 탭의 틈 칸 · 홈 '계획 넣기' · '넣기'에서 연다.
// 머리(요일 · 시각 · 길이) → 챌린지 하나 고르기 → 얼마나(30분 · 1시간 · 2시간 · 틈 전부) → 언제(이번 주만 · 매주). 저장은 머리 오른쪽 '넣기'.
// 이미 있는 계획을 누르면 고치기: 챌린지 · 길이만 바꾸고(요일 · 반복은 지우고 다시), 아래 '계획 빼기'.
// 시작 시각은 못 고른다 — 그 틈에 이미 있는 계획 뒤부터(lib/plans.ts freeSpan). 겹침은 서버가 409 PLAN_OVERLAP.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { isCountCh } from '@/components/home-now-list';
import { Button, Chip, Pressable, Sheet, Text } from '@/components/ui';
import { ApiError, createPlan, deletePlan, type Plan, updatePlan } from '@/lib/api';
import { lengthOptions, progressText } from '@/lib/plans';
import type { TodayChallenge } from '@/lib/records';
import { space } from '@/lib/theme';
import { minutesKo } from '@/lib/time';
import { DAY_NAMES } from '@/lib/timetable-draft';
import { hhmm } from '@/lib/today-gaps';
import { usePalette } from '@/lib/use-palette';

// 새 계획 = 자리(span) · 고치기 = 계획(plan) + 그 계획이 늘어날 수 있는 끝(maxEnd)
export type PlanTarget =
  | { kind: 'new'; weekday: number; startMin: number; endMin: number; challengeId?: string }
  | { kind: 'edit'; plan: Plan; maxEnd: number };

export function PlanSheet({
  target,
  challenges,
  todayIdx,
  onClose,
  onSaved,
}: {
  target: PlanTarget;
  challenges: TodayChallenge[];
  todayIdx: number | null;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const c = usePalette();
  const editing = target.kind === 'edit' ? target.plan : null;
  const weekday = editing ? editing.weekday : (target as { weekday: number }).weekday;
  const startMin = editing ? editing.startMin : (target as { startMin: number }).startMin;
  const maxEnd = target.kind === 'edit' ? target.maxEnd : target.endMin;
  const avail = maxEnd - startMin;
  const options = lengthOptions(avail);
  const [challengeId, setChallengeId] = useState<string | null>(
    editing?.challengeId ?? (target.kind === 'new' ? (target.challengeId ?? null) : null),
  );
  const [minutes, setMinutes] = useState<number>(() => {
    const cur = editing ? editing.endMin - editing.startMin : null;
    if (cur !== null) return Math.min(cur, avail);
    return options.find((o) => o.minutes === 60)?.minutes ?? options[options.length - 1]!.minutes;
  });
  const [repeats, setRepeats] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // 고치는 계획의 지금 길이가 칩에 없으면(예: 1시간 40분) 그 길이도 칩으로
  const chips = options.some((o) => o.minutes === minutes)
    ? options
    : [{ label: minutesKo(minutes), minutes }, ...options].sort((a, b) => a.minutes - b.minutes);

  const fail = (e: unknown, fallback: string) =>
    setErr(e instanceof ApiError ? (e.code === 'PLAN_OVERLAP' ? '그 시간에 다른 계획 있음' : e.message) : fallback);
  const save = async () => {
    if (!challengeId || busy) return;
    setBusy(true);
    setErr(null);
    try {
      if (editing) await updatePlan(editing.id, { challengeId, endMin: startMin + minutes });
      else await createPlan({ challengeId, weekday, startMin, endMin: startMin + minutes, repeats });
      onSaved(editing ? '계획 저장' : '계획 넣음');
    } catch (e) {
      fail(e, '저장 실패');
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!editing || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await deletePlan(editing.id);
      onSaved('계획 뺌');
    } catch (e) {
      fail(e, '빼기 실패');
      setBusy(false);
    }
  };

  const day = weekday === todayIdx ? '오늘' : `${DAY_NAMES[weekday]}요일`;
  return (
    <Sheet
      open
      onClose={onClose}
      title={editing ? '계획 고치기' : '계획 넣기'}
      action={{ label: editing ? '저장' : '넣기', onPress: () => void save(), disabled: !challengeId || busy }}
    >
      <Text kind="sub" color="teum" num style={styles.bold}>
        {`${day} ${hhmm(startMin)} – ${hhmm(startMin + minutes)} · ${minutesKo(minutes)}`}
      </Text>

      {challenges.length === 0 ? (
        <Text kind="sub" color="inkSub">
          챌린지 없음
        </Text>
      ) : (
        <View accessibilityRole="radiogroup">
          {challenges.map((ch, i) => {
            const on = ch.id === challengeId;
            return (
              <Pressable
                key={ch.id}
                onPress={() => setChallengeId(ch.id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                aria-checked={on}
                accessibilityLabel={ch.name}
                style={[styles.item, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
              >
                <View style={styles.grow}>
                  <Text kind="strong" numberOfLines={1}>
                    {ch.name}
                  </Text>
                  <Text kind="xs" color="inkSub" num>
                    {progressText({ target: ch.target, progress: ch.progress, count: isCountCh(ch) })}
                  </Text>
                </View>
                <View
                  style={[
                    styles.dot,
                    on ? { backgroundColor: c.teum, borderColor: c.teum } : { borderColor: c.track },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={styles.sec}>
        <Text kind="sub" color="inkSub">
          얼마나
        </Text>
        <View style={styles.chips}>
          {chips.map((o) => (
            <Chip key={o.minutes} label={o.label} on={o.minutes === minutes} onPress={() => setMinutes(o.minutes)} />
          ))}
        </View>
      </View>

      {editing ? (
        <Text kind="xs" color="inkSub">
          {editing.repeats ? `매주 ${DAY_NAMES[weekday]}요일` : '이번 주만'}
        </Text>
      ) : (
        <View style={styles.sec}>
          <Text kind="sub" color="inkSub">
            언제
          </Text>
          <View style={styles.chips}>
            <Chip label="이번 주만" on={!repeats} onPress={() => setRepeats(false)} />
            <Chip label={`매주 ${DAY_NAMES[weekday]}요일`} on={repeats} onPress={() => setRepeats(true)} />
          </View>
        </View>
      )}

      {err ? (
        <Text kind="xs" accessibilityLiveRegion="polite">
          {err}
        </Text>
      ) : null}
      {editing ? (
        <View style={styles.more}>
          <Button kind="text" onPress={() => void remove()} disabled={busy}>
            계획 빼기
          </Button>
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  bold: { fontWeight: '700' },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 52, paddingVertical: space.s },
  grow: { flex: 1, gap: 2, minWidth: 0 },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  sec: { gap: space.s },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  more: { alignItems: 'center' },
});
