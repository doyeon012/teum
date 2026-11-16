// 17 다음 달 목표(#37) — ?month=YYYY-MM(정할 달, 없으면 이번 달). 한 달 방향을 추상적으로: 문장만 써도 되고 숫자는 선택.
// 위: 그 달 목표(줄을 누르면 고치기·지우기 시트, '+ 목표') · 지난달 목표 불러오기 · '첫 주 정하기'(8번). 3~5개 권장, 막지는 않음(서버 10개).
// 아래: 그 전 달 돌아보기(GET /months/{전 달}/review — 목표마다 쌓인 시간·횟수, '완료'). 사실만.
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Chip, ListRow, Loading, ProgressBar, ScreenHeader, Section, Sheet, Text } from '@/components/ui';
import {
  ApiError,
  createMonthlyGoal,
  deleteMonthlyGoal,
  getMonthlyGoals,
  getMonthReview,
  type MonthlyGoal,
  patchMonthlyGoal,
} from '@/lib/api';
import { kstMondayOf, kstToday } from '@/lib/challenge-draft';
import { goalProgressText, goalTargetText, monthLabel, monthOfWeek, shiftMonth } from '@/lib/month';
import { radius, space, text } from '@/lib/theme';
import { minutesKo } from '@/lib/time';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

export default function MonthScreen() {
  const c = usePalette();
  const params = useLocalSearchParams<{ month?: string }>();
  const thisMonth = monthOfWeek(kstMondayOf(kstToday()));
  const month = params.month && /^\d{4}-\d{2}$/.test(params.month) ? params.month : thisMonth;
  const prev = shiftMonth(month, -1);
  const [key, setKey] = useState(0);
  const goals = useApi((signal) => getMonthlyGoals(month, signal), [month, key]);
  const past = useApi((signal) => getMonthReview(prev, signal), [prev, key]);
  const prevGoals = useApi((signal) => getMonthlyGoals(prev, signal), [prev, key]);
  const [editing, setEditing] = useState<MonthlyGoal | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const reload = () => setKey((k) => k + 1);

  if (goals.error instanceof ApiError && goals.error.status === 401) return <Redirect href="/" />;
  if (!goals.data) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Text kind="title">{monthLabel(month)} 목표</Text>
          <Loading error={goals.error} onRetry={reload} />
        </View>
      </SafeAreaView>
    );
  }

  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      await fn();
      reload();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '오프라인');
    } finally {
      setBusy(false);
    }
  };
  const list = goals.data.goals;
  const have = new Set(list.map((g) => g.sentence));
  const importable = (prevGoals.data?.goals ?? []).filter((g) => !have.has(g.sentence));
  const r = past.data;
  const showPast = r && (r.goals.length > 0 || r.challenges.length > 0);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <ScreenHeader title={`${monthLabel(month)} 목표`} back={{ fallback: '/challenges' }} />

        {/* 1 그 달 목표 — 한 카드 안 목록 줄. 누르면 고치기 시트(지우기도 거기서). 제목이 'N월 목표'라 칸 제목은 없음 */}
        <Section>
          <Card style={styles.listCard}>
            {list.map((g, i) => (
              <ListRow
                key={g.id}
                first={i === 0}
                title={g.sentence}
                sub={g.doneAt ? '완료 ✓' : undefined}
                right={goalTargetText(g.target, g.unit) ?? undefined}
                onPress={busy ? undefined : () => setEditing(g)}
                a11y={`${g.sentence} 고치기`}
              />
            ))}
            <ListRow
              first={list.length === 0}
              title="+ 목표"
              accent
              onPress={busy ? undefined : () => setEditing('new')}
            />
          </Card>
          {list.length === 0 ? (
            <Text kind="xs" color="inkSub">
              예: 이직 서류 10곳 넣기 · 책 두 권 끝내기
            </Text>
          ) : null}
          {importable.length ? (
            <View style={styles.import}>
              <Text kind="xs" color="inkSub">
                {monthLabel(prev)} 목표 이어가기
              </Text>
              <View style={styles.chips}>
                {importable.map((g) => (
                  <Chip
                    key={g.id}
                    label={`+ ${g.sentence}`}
                    onPress={() => void run(() => createMonthlyGoal({ month, copyFrom: g.id }))}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </Section>
        {err ? (
          <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
            {err}
          </Text>
        ) : null}

        {/* 2 지난달 돌아보기 — 사실만 */}
        {showPast ? (
          <Section title={`${monthLabel(prev)} 돌아보기`}>
            <Card style={styles.listCard}>
              {r.goals.map((g, i) => (
                <View
                  key={g.id}
                  style={[
                    styles.pastRow,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
                  ]}
                >
                  <View style={styles.grow}>
                    <Text kind="strong">{g.sentence}</Text>
                    <Text kind="xs" color="inkSub" num>
                      {goalProgressText(g.minutes, g.count, g.target, g.unit)}
                      {g.challenges.length ? ` · ${g.challenges.join(', ')}` : ''}
                    </Text>
                  </View>
                  <Chip
                    label={g.doneAt ? '완료 ✓' : '완료'}
                    on={!!g.doneAt}
                    onPress={() => void run(() => patchMonthlyGoal(g.id, { done: !g.doneAt }))}
                  />
                </View>
              ))}
              {r.challenges.map((ch, i) => (
                <View
                  key={ch.id}
                  style={[
                    styles.monthCh,
                    (i > 0 || r.goals.length > 0) && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: c.line,
                    },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <Text kind="strong" style={styles.grow} numberOfLines={1}>
                      {ch.name}
                    </Text>
                    <Text kind="sub" color="inkSub" num>
                      {ch.measure === 'time' && !ch.isHabit
                        ? `${minutesKo(ch.progress)} / ${minutesKo(ch.target)}`
                        : `${ch.progress} / ${ch.target}회`}
                    </Text>
                  </View>
                  {ch.achievedRate !== null ? <ProgressBar ratio={ch.achievedRate} /> : null}
                </View>
              ))}
            </Card>
            {!r.finalized ? (
              <Text kind="xs" color="inkSub" style={styles.foot}>
                {monthLabel(month)} 1일 낮 12시 확정
              </Text>
            ) : null}
          </Section>
        ) : null}

        {/* 3 첫 주로 */}
        <Button onPress={() => router.navigate('/challenges')}>
          {month === thisMonth ? '이번 주 챌린지 정하기' : `${monthLabel(month)} 첫 주 정하기`}
        </Button>
      </ScrollView>

      {editing ? (
        <GoalSheet
          goal={editing === 'new' ? null : editing}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={(body) =>
            run(async () => {
              if (editing === 'new') await createMonthlyGoal({ month, ...body });
              else await patchMonthlyGoal(editing.id, body);
              setEditing(null);
            })
          }
          onDelete={
            editing === 'new'
              ? undefined
              : () =>
                  run(async () => {
                    await deleteMonthlyGoal(editing.id);
                    setEditing(null);
                  })
          }
        />
      ) : null}
    </SafeAreaView>
  );
}

type GoalBody = { sentence: string; target: number | null; unit: 'minutes' | 'count' | null };

// 목표 한 개 — 문장 + 숫자(선택: 없음 · 시간 · 횟수). '지원 10곳'의 '곳' 같은 단위 글자는 문장에(기획노트).
// 고칠 때는 아래 '지우기'(한 번 더 묻기) — 지워도 챌린지는 그대로.
function GoalSheet({
  goal,
  busy,
  onClose,
  onSave,
  onDelete,
}: {
  goal: MonthlyGoal | null;
  busy: boolean;
  onClose: () => void;
  onSave: (b: GoalBody) => void;
  onDelete?: () => void;
}) {
  const c = usePalette();
  const [sentence, setSentence] = useState(goal?.sentence ?? '');
  const [unit, setUnit] = useState<GoalBody['unit']>(goal?.unit ?? null);
  const [num, setNum] = useState(
    goal?.target == null ? '' : String(goal.unit === 'minutes' ? Math.round(goal.target / 60) : goal.target),
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const n = Number.parseInt(num, 10);
  const numOk = unit === null || (Number.isFinite(n) && n > 0);
  const ok = sentence.trim().length > 0 && numOk;
  const inputStyle = [
    styles.input,
    text.body,
    styles.inputSize,
    { color: c.ink, backgroundColor: c.surface, borderColor: c.track },
  ];
  return (
    <Sheet
      open
      onClose={onClose}
      title={goal ? '목표 고치기' : '목표 더하기'}
      footer={
        <View style={styles.footer}>
          <Button
            onPress={() =>
              onSave({
                sentence: sentence.trim(),
                unit,
                target: unit === null ? null : unit === 'minutes' ? n * 60 : n,
              })
            }
            disabled={!ok}
            busy={busy}
          >
            저장
          </Button>
          {onDelete ? (
            confirmDelete ? (
              <View style={styles.rowEnd}>
                <View style={styles.grow} />
                <Button kind="text" onPress={() => setConfirmDelete(false)} disabled={busy}>
                  취소
                </Button>
                <Button kind="secondary" onPress={onDelete} busy={busy}>
                  지우기
                </Button>
              </View>
            ) : (
              <Button kind="text" onPress={() => setConfirmDelete(true)} disabled={busy}>
                지우기
              </Button>
            )
          ) : null}
        </View>
      }
    >
      <View style={styles.field}>
        <Text kind="sub" color="inkSub" nativeID="goal-sentence">
          목표
        </Text>
        <TextInput
          value={sentence}
          onChangeText={setSentence}
          placeholder="예: 이직 서류 10곳 넣기"
          placeholderTextColor={c.inkSub}
          maxLength={60}
          accessibilityLabelledBy="goal-sentence"
          style={inputStyle}
        />
      </View>
      <View style={styles.field}>
        <Text kind="sub" color="inkSub">
          숫자 · 선택
        </Text>
        <View style={styles.chips} accessibilityRole="radiogroup">
          <Chip label="없음" on={unit === null} onPress={() => setUnit(null)} />
          <Chip label="시간" on={unit === 'minutes'} onPress={() => setUnit('minutes')} />
          <Chip label="횟수" on={unit === 'count'} onPress={() => setUnit('count')} />
        </View>
        {unit ? (
          <View style={styles.numRow}>
            <TextInput
              value={num}
              onChangeText={(t) => setNum(t.replace(/[^0-9]/g, '').slice(0, 4))}
              keyboardType="number-pad"
              inputMode="numeric"
              placeholder={unit === 'minutes' ? '10' : '8'}
              placeholderTextColor={c.inkSub}
              accessibilityLabel={unit === 'minutes' ? '몇 시간' : '몇 회'}
              style={[...inputStyle, styles.num]}
            />
            <Text kind="strong">{unit === 'minutes' ? '시간' : '회'}</Text>
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.xxl, gap: space.xl },
  grow: { flex: 1 },
  listCard: { paddingVertical: space.xs, gap: 0 },
  pastRow: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 46, paddingVertical: space.s },
  monthCh: { gap: space.xs, paddingVertical: space.s },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  rowEnd: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.s, flexWrap: 'wrap' },
  import: { gap: space.xs, marginTop: space.m },
  foot: { marginTop: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  field: { gap: space.s },
  footer: { gap: space.xs },
  numRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  num: { width: 96 },
  inputSize: { fontSize: 16 }, // 16 미만이면 iOS 웹에서 확대(mobile-native)
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    minHeight: 46,
  },
});
