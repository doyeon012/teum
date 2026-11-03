// 17 다음 달 목표(#37) — ?month=YYYY-MM(정할 달, 없으면 이번 달). 한 달 방향을 추상적으로: 문장만 써도 되고 숫자는 선택.
// 위: 그 전 달 돌아보기(GET /months/{전 달}/review — 목표마다 쌓인 시간·횟수, '끝냈어요'). 사실만.
// 아래: 그 달 목표(더하기·고치기·지우기) · 지난달 목표 불러오기 · '첫 주 정하러 가기'(8번). 3~5개 권장, 막지는 않음(서버 10개).
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Chip, Loading, Pressable, ProgressBar, Sheet, Text } from '@/components/ui';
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
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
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
      setErr(e instanceof ApiError ? e.message : '연결되면 할 수 있어요');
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
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/challenges'))} accessibilityRole="button" accessibilityLabel="뒤로" style={styles.back}>
          <Text kind="sub" color="accent">
            ‹ 뒤로
          </Text>
        </Pressable>

        {/* 1 지난달 돌아보기 — 사실만 */}
        {showPast ? (
          <Card>
            <Text kind="strong">{monthLabel(prev)} 돌아보기</Text>
            {!r.finalized ? (
              <Text kind="xs" color="inkSub">
                {monthLabel(month)} 1일 낮 12시에 확정돼요. 그 전엔 숫자가 바뀔 수 있어요
              </Text>
            ) : null}
            {r.goals.map((g) => (
              <View key={g.id} style={styles.pastRow}>
                <View style={styles.grow}>
                  <Text kind="body2">{g.sentence}</Text>
                  <Text kind="xs" color="inkSub" num>
                    {goalProgressText(g.minutes, g.count, g.target, g.unit)}
                    {g.challenges.length ? ` · ${g.challenges.join(', ')}` : ''}
                  </Text>
                </View>
                <Chip
                  label={g.doneAt ? '끝냈어요 ✓' : '끝냈어요'}
                  on={!!g.doneAt}
                  onPress={() => void run(() => patchMonthlyGoal(g.id, { done: !g.doneAt }))}
                />
              </View>
            ))}
            {r.challenges.map((ch) => (
              <View key={ch.id} style={styles.monthCh}>
                <View style={styles.rowBetween}>
                  <Text kind="body2">{ch.name}</Text>
                  <Text kind="sub" color="inkSub" num>
                    {ch.measure === 'time' && !ch.isHabit ? `${minutesKo(ch.progress)} / ${minutesKo(ch.target)}` : `${ch.progress} / ${ch.target}회`}
                  </Text>
                </View>
                {ch.achievedRate !== null ? <ProgressBar ratio={ch.achievedRate} /> : null}
              </View>
            ))}
          </Card>
        ) : null}

        {/* 2 그 달 목표 */}
        <Text kind="title">{monthLabel(month)}엔 뭘 하고 싶어요?</Text>
        <Text kind="sub" color="inkSub">
          문장만 써도 돼요. 숫자는 선택이에요. 챌린지를 만들 때 연결하면 시간이 여기 쌓여요
        </Text>
        {list.map((g) => (
          <Card key={g.id}>
            <View style={styles.rowBetween}>
              <View style={styles.grow}>
                <Text kind="body2">{g.sentence}</Text>
                <Text kind="xs" color="inkSub" num>
                  {goalTargetText(g.target, g.unit) ?? '숫자 없음'}
                  {g.doneAt ? ' · 끝냈어요 ✓' : ''}
                </Text>
              </View>
              <Button kind="text" onPress={() => setEditing(g)} disabled={busy}>
                고치기
              </Button>
              {confirmDelete !== g.id ? (
                <Button kind="text" onPress={() => setConfirmDelete(g.id)} disabled={busy}>
                  지우기
                </Button>
              ) : null}
            </View>
            {confirmDelete === g.id ? (
              <View style={styles.rowEnd}>
                <Text kind="xs" color="inkSub" style={styles.grow}>
                  지우면 연결된 챌린지는 그대로, 연결만 풀려요
                </Text>
                <Button kind="text" onPress={() => setConfirmDelete(null)} disabled={busy}>
                  취소
                </Button>
                <Button kind="secondary" onPress={() => void run(async () => (await deleteMonthlyGoal(g.id), setConfirmDelete(null)))} busy={busy}>
                  지우기
                </Button>
              </View>
            ) : null}
          </Card>
        ))}

        {/* 3 + 목표 · 지난달 불러오기 */}
        <Button kind="secondary" onPress={() => setEditing('new')} disabled={busy}>
          + 목표
        </Button>
        {importable.length ? (
          <View style={styles.import}>
            <Text kind="xs" color="inkSub">
              {monthLabel(prev)} 목표 이어가기
            </Text>
            <View style={styles.chips}>
              {importable.map((g) => (
                <Chip key={g.id} label={`+ ${g.sentence}`} onPress={() => void run(() => createMonthlyGoal({ month, copyFrom: g.id }))} />
              ))}
            </View>
          </View>
        ) : null}
        {err ? (
          <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
            {err}
          </Text>
        ) : null}

        {/* 4 첫 주로 */}
        <Button onPress={() => router.navigate('/challenges')}>{month === thisMonth ? '이번 주 챌린지 정하러 가기' : `${monthLabel(month)} 첫 주 정하러 가기`}</Button>
      </ScrollView>

      {editing ? (
        <GoalSheet
          goal={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(body) =>
            run(async () => {
              if (editing === 'new') await createMonthlyGoal({ month, ...body });
              else await patchMonthlyGoal(editing.id, body);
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
function GoalSheet({ goal, onClose, onSave }: { goal: MonthlyGoal | null; onClose: () => void; onSave: (b: GoalBody) => void }) {
  const c = usePalette();
  const [sentence, setSentence] = useState(goal?.sentence ?? '');
  const [unit, setUnit] = useState<GoalBody['unit']>(goal?.unit ?? null);
  const [num, setNum] = useState(goal?.target == null ? '' : String(goal.unit === 'minutes' ? Math.round(goal.target / 60) : goal.target));
  const n = Number.parseInt(num, 10);
  const numOk = unit === null || (Number.isFinite(n) && n > 0);
  const ok = sentence.trim().length > 0 && numOk;
  const inputStyle = [styles.input, text.body, styles.inputSize, { color: c.ink, backgroundColor: c.surface, borderColor: c.track }];
  return (
    <Sheet
      open
      onClose={onClose}
      title={goal ? '목표 고치기' : '목표 더하기'}
      footer={
        <Button onPress={() => onSave({ sentence: sentence.trim(), unit, target: unit === null ? null : unit === 'minutes' ? n * 60 : n })} disabled={!ok}>
          저장
        </Button>
      }
    >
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
      <Text kind="sub" color="inkSub">
        숫자 (선택)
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
          <Text kind="body2">{unit === 'minutes' ? '시간' : '회'}</Text>
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.l, paddingBottom: space.xl, gap: space.m },
  back: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  grow: { flex: 1 },
  pastRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  monthCh: { gap: space.xs },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  rowEnd: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.s, flexWrap: 'wrap' },
  import: { gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  numRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  num: { width: 96 },
  inputSize: { fontSize: 16 }, // 16 미만이면 iOS 웹에서 확대(mobile-native)
  input: { borderWidth: 1, borderRadius: radius.m, paddingHorizontal: space.l, paddingVertical: space.m, minHeight: 48 },
});
