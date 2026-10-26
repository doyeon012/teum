// 13 챌린지 만들기 — 혼자. GET /categories + GET /weeks/current(틈) → POST /challenges (화면별데이터 13번).
// 틈이 엔진: 목표를 고르는 동안 "이번 주 틈의 12%" 와 "네 틈 기준 2시간 30분~4시간" 이 같이 움직인다. 틈보다 커도 막지 않고 한 줄 경고.
// 수정 모드(?id=): 이름·카테고리·반복·이번 기간 목표만 고치고, 측정·기간·습관은 잠금(새로 만든다). 아래 '끝내기'. ?name= 은 첫 주 추천에서 이름만 채워 옴.
// 그룹·언제(when_hint)·월 목표 연결은 ⑤·④.
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Chip, Loading, Pressable, TeumRatio, Text, Warn } from '@/components/ui';
import {
  ApiError,
  archiveChallenge,
  type ChallengeCard,
  type ChallengeResult,
  createChallenge,
  getCategories,
  getChallenges,
  getWeek,
  patchChallenge,
  setChallengeTarget,
  type TopCategory,
  type Week,
} from '@/lib/api';
import {
  gapUse,
  kstMondayOf,
  kstToday,
  MEASURE_LABEL,
  monthStartOfWeek,
  type Measure,
  type Period,
  PERIOD_LABEL,
  percentOfGap,
  periodGapEstimate,
  recommendRange,
  timeStep,
} from '@/lib/challenge-draft';
import { minutesKo } from '@/lib/time';
import { radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

const MEASURES: Measure[] = ['time', 'count', 'count_min'];
const PERIODS: Period[] = ['week', 'month'];

export default function NewChallengeScreen() {
  const c = usePalette();
  const params = useLocalSearchParams<{ id?: string; name?: string }>();
  const editId = typeof params.id === 'string' ? params.id : null;
  const cats = useApi((signal) => getCategories(false, signal));
  // 시간표가 없으면(409) 틈 없이 만들 수 있게 — 틈 줄만 숨긴다
  const week = useApi(async (signal) => {
    try {
      return await getWeek('current', signal);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NO_TIMETABLE') return null;
      throw e;
    }
  });
  // 수정 모드: 카드 한 장은 정하기 응답에서 찾는다(목록 API 하나로 충분, 10-25)
  const list = useApi(async (signal) => (editId ? (await getChallenges('current', signal)).challenges.find((x) => x.id === editId) ?? null : null), [editId]);

  const authErr = [cats.error, week.error, list.error].some((e) => e instanceof ApiError && e.status === 401);
  if (authErr) return <Redirect href="/" />;
  if (!cats.data || week.loading || week.error || list.loading || list.error) {
    const err = cats.error ?? week.error ?? list.error;
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Loading error={err} onRetry={() => (cats.error ? cats.reload() : week.error ? week.reload() : list.reload())} />
        </View>
      </SafeAreaView>
    );
  }
  if (editId && !list.data) return <Redirect href="/challenges" />; // 끝냈거나 남의 것
  return <ChallengeForm cats={cats.data} week={week.data} initial={list.data} prefillName={typeof params.name === 'string' ? params.name : ''} />;
}

// 입력 상태는 여기서 — 수정 모드면 카드 값으로 시작한다(위에서 다 불러온 뒤 한 번만 만들어지니 effect 가 필요 없다)
function ChallengeForm({ cats, week, initial, prefillName }: { cats: TopCategory[]; week: Week | null; initial: ChallengeCard | null; prefillName: string }) {
  const c = usePalette();
  const edit = initial !== null;
  const init = initial?.myPeriod ?? null;
  const [name, setName] = useState(initial?.name ?? prefillName);
  const [categoryId, setCategoryId] = useState<string | null>(initial?.categoryId ?? null);
  const [openTop, setOpenTop] = useState<string | null>(null); // 소분류를 펼친 대분류
  const [measure, setMeasure] = useState<Measure>(initial?.measure ?? 'time');
  const [period, setPeriod] = useState<Period>(initial?.period ?? 'week');
  const [repeats, setRepeats] = useState(initial?.repeats ?? true);
  const [isHabit, setIsHabit] = useState(initial?.isHabit ?? false);
  const [minutes, setMinutes] = useState(init && initial?.measure === 'time' ? init.target : 180); // time 목표(분)
  const [count, setCount] = useState(init && initial?.measure !== 'time' ? init.target : 3); // count·count_min 목표(회)
  const [minSession, setMinSession] = useState(init?.minSessionMinutes ?? 30); // count_min 1회 최소(분)
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<ChallengeResult | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const today = useMemo(() => kstToday(), []);
  const weekGap = week?.gap.gapMinutes ?? null;
  const periodGap = weekGap === null ? null : periodGapEstimate(period, weekGap, today);
  const target = measure === 'time' ? minutes : count;
  const use = gapUse(measure, isHabit, target, measure === 'count_min' ? minSession : null);
  const percent = periodGap === null || (measure === 'count' && !isHabit) || isHabit ? null : percentOfGap(use, periodGap);
  const overGap = periodGap !== null && use > periodGap;
  const range = periodGap === null ? null : recommendRange(periodGap);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/challenges'));

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setErr(null);
    try {
      if (initial) {
        // 바뀐 칸만 PATCH, 목표는 바뀌었거나 이번 기간 것이 없으면 PUT(그 기간 시작일 = 이번 주 월요일 또는 이번 달 1일)
        const patch: Parameters<typeof patchChallenge>[1] = {};
        if (trimmed !== initial.name) patch.name = trimmed;
        if (categoryId !== initial.categoryId) patch.categoryId = categoryId;
        if (repeats !== initial.repeats) patch.repeats = repeats;
        const ch = Object.keys(patch).length ? await patchChallenge(initial.id, patch) : initial;
        const minArg = measure === 'count_min' ? minSession : null;
        const changed = !init || init.target !== target || (init.minSessionMinutes ?? null) !== minArg;
        if (changed) {
          const monday = week?.weekStart ?? kstMondayOf(today);
          const start = period === 'week' ? monday : monthStartOfWeek(monday); // 목록·서버와 같은 '이번 달' 규칙
          setDone(await setChallengeTarget(initial.id, start, { target, ...(minArg !== null ? { minSessionMinutes: minArg } : {}) }));
        } else {
          setDone({ challenge: { ...ch, myPeriod: init }, warnings: [], gapMinutes: periodGap });
        }
        return;
      }
      const res = await createChallenge({
        name: trimmed,
        categoryId,
        measure,
        period,
        repeats,
        isHabit,
        target,
        ...(measure === 'count_min' ? { minSessionMinutes: minSession } : {}),
      });
      setDone(res);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : edit ? '저장하지 못했어요' : '만들지 못했어요');
    } finally {
      setBusy(false);
    }
  };

  const end = async () => {
    if (!initial || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await archiveChallenge(initial.id);
      router.replace('/challenges');
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '끝내지 못했어요');
      setBusy(false);
    }
  };

  if (done) {
    const p = done.challenge.myPeriod;
    const donePct = done.gapMinutes && p ? percentOfGap(gapUse(done.challenge.measure, done.challenge.isHabit, p.target, p.minSessionMinutes), done.gapMinutes) : null;
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={[styles.pad, styles.center]}>
          <Card tone="ok" style={styles.doneCard}>
            <Text kind="title2">‘{done.challenge.name}’ {edit ? '저장했어요' : '만들었어요'}</Text>
            <Text kind="sub" color="inkSub">
              {PERIOD_LABEL[done.challenge.period]} 목표 {targetText(done.challenge.measure, p?.target ?? 0, p?.minSessionMinutes ?? null)}
            </Text>
            {donePct !== null && !done.challenge.isHabit && done.challenge.measure !== 'count' ? <TeumRatio percent={donePct} /> : null}
            {done.warnings.some((w) => w.code === 'OVER_GAP') ? <Warn>틈보다 큰 목표예요. 그대로 두어도 되고, 정하기 화면에서 줄일 수 있어요</Warn> : null}
          </Card>
          <Button onPress={goBack}>챌린지 탭으로</Button>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <View style={styles.head}>
          <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="챌린지로" hitSlop={12} style={styles.back}>
            <Text color="accent">‹ 챌린지</Text>
          </Pressable>
          <Text kind="title">{edit ? '챌린지 고치기' : '챌린지 만들기'}</Text>
          <Text kind="sub" color="inkSub">
            {edit ? '측정·기간은 못 바꿔요(지난 달성률 보호) — 바꾸려면 새로 만들어요' : '이번 주 틈 중 얼마를 쓸지 정해요. 혼자 하는 챌린지부터.'}
          </Text>
        </View>

        {/* 1 이름 */}
        <Card>
          <Text kind="strong">이름</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="예: 독서"
            placeholderTextColor={c.inkSub}
            maxLength={30}
            autoComplete="off"
            autoCorrect={false}
            returnKeyType="done"
            accessibilityLabel="챌린지 이름"
            style={[styles.input, { borderColor: c.line, color: c.ink, backgroundColor: c.bg }]}
          />
        </Card>

        {/* 2 카테고리 — 대분류 칩, 누르면 그 밑 소분류 칩이 펼쳐짐. 선택은 하나 */}
        <Card>
          <Text kind="strong">카테고리</Text>
          <Text kind="xs" color="inkSub">
            없어도 돼요. 소분류가 있으면 대분류를 누르면 보여요.
          </Text>
          <CategoryPicker tops={cats} value={categoryId} onChange={setCategoryId} openTop={openTop} setOpenTop={setOpenTop} />
        </Card>

        {/* 3 측정 · 기간 · 다음에도 */}
        <Card>
          <Text kind="strong">어떻게 셀까요</Text>
          <View style={styles.chips}>
            {MEASURES.map((m) => (
              <Chip key={m} label={MEASURE_LABEL[m]} on={measure === m} onPress={() => setMeasure(m)} fixed={edit && measure === m} disabled={edit && measure !== m} />
            ))}
          </View>
          <Text kind="xs" color="inkSub">
            {measure === 'time' ? '쓴 시간을 다 더해요' : measure === 'count' ? '한 번 할 때마다 1회' : '1회에 최소 몇 분은 해야 1회로 쳐요'}
          </Text>
          <Text kind="strong" style={styles.gapTop}>
            기간
          </Text>
          <View style={styles.chips}>
            {PERIODS.map((p) => (
              <Chip key={p} label={PERIOD_LABEL[p]} on={period === p} onPress={() => setPeriod(p)} fixed={edit && period === p} disabled={edit && period !== p} />
            ))}
          </View>
          <Text kind="strong" style={styles.gapTop}>
            끝나면
          </Text>
          <View style={styles.chips}>
            <Chip label="다음에도 이어하기" on={repeats} onPress={() => setRepeats(true)} />
            <Chip label="끝나면 끝" on={!repeats} onPress={() => setRepeats(false)} />
          </View>
          <Text kind="strong" style={styles.gapTop}>
            습관인가요
          </Text>
          <View style={styles.chips}>
            <Chip label="습관 · 틈 0분" on={isHabit} onPress={() => setIsHabit((v) => !v)} fixed={edit && isHabit} disabled={edit && !isHabit} />
          </View>
          <Text kind="xs" color="inkSub">
            시간이 거의 안 드는 일(물 마시기·스트레칭)은 틈을 안 쓰는 걸로 쳐요
          </Text>
        </Card>

        {/* 4 내 목표 + 틈 기준 */}
        <Card>
          <Text kind="strong">내 목표</Text>
          {measure === 'time' ? (
            <Stepper
              label="시간"
              text={minutesKo(minutes)}
              onDec={() => setMinutes((v) => timeStep(v, -1))}
              onInc={() => setMinutes((v) => timeStep(v, 1))}
              hint={range && !isHabit ? `네 틈 기준 ${minutesKo(range[0])}~${minutesKo(range[1])}` : undefined}
            />
          ) : (
            <Stepper
              label="횟수"
              text={`${count}회`}
              onDec={() => setCount((v) => Math.max(isHabit ? 0 : 1, v - 1))}
              onInc={() => setCount((v) => Math.min(1000, v + 1))}
            />
          )}
          {measure === 'count_min' ? (
            <Stepper
              label="1회 최소"
              text={minutesKo(minSession)}
              onDec={() => setMinSession((v) => Math.max(10, timeStep(v, -1)))}
              onInc={() => setMinSession((v) => Math.min(1440, timeStep(v, 1)))}
            />
          ) : null}
          {percent !== null ? (
            <View style={styles.row}>
              <TeumRatio percent={percent} />
              <Text kind="xs" color="inkSub">
                {period === 'week' ? '이번 주 틈' : '이번 달 틈(어림)'} {minutesKo(periodGap ?? 0)} 중 {minutesKo(use)}
              </Text>
            </View>
          ) : null}
          {isHabit ? (
            <Text kind="xs" color="inkSub">
              습관은 틈을 쓰지 않는 걸로 쳐요
            </Text>
          ) : measure === 'count' ? (
            <Text kind="xs" color="inkSub">
              횟수만 세면 틈 대비 %는 안 나와요. 보고 싶으면 ‘횟수 + 최소’로
            </Text>
          ) : weekGap === null ? (
            <Text kind="xs" color="inkSub">
              시간표를 넣으면 틈 기준 추천이 보여요
            </Text>
          ) : null}
          {overGap ? <Warn>틈보다 큰 목표예요. 그대로 만들어도 돼요</Warn> : null}
        </Card>

        {err ? (
          <Text kind="sub" color="inkSub" accessibilityLiveRegion="polite">
            {err}
          </Text>
        ) : null}
        <Button onPress={() => void submit()} busy={busy} disabled={!name.trim() || (target === 0 && !isHabit)}>
          {edit ? '저장' : '만들기'}
        </Button>
        {edit ? (
          confirmEnd ? (
            <Card>
              <Text kind="sub">끝내면 목록에서 사라지고, 기록은 남아요. 다시 살릴 수는 없어요</Text>
              <View style={styles.rowEnd}>
                <Button kind="text" onPress={() => setConfirmEnd(false)} disabled={busy}>
                  취소
                </Button>
                <Button kind="secondary" onPress={() => void end()} busy={busy}>
                  끝내기
                </Button>
              </View>
            </Card>
          ) : (
            <Button kind="text" onPress={() => setConfirmEnd(true)} disabled={busy}>
              끝내기
            </Button>
          )
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function targetText(measure: Measure, target: number, minSession: number | null): string {
  if (measure === 'time') return minutesKo(target);
  return measure === 'count_min' ? `${target}회 · 1회 ${minutesKo(minSession ?? 0)} 이상` : `${target}회`;
}

function CategoryPicker({
  tops,
  value,
  onChange,
  openTop,
  setOpenTop,
}: {
  tops: TopCategory[];
  value: string | null;
  onChange: (id: string | null) => void;
  openTop: string | null;
  setOpenTop: (id: string | null) => void;
}) {
  const open = tops.find((t) => t.id === openTop);
  return (
    <View style={styles.pickerWrap}>
      <View style={styles.chips}>
        <Chip label="없음" on={value === null} onPress={() => onChange(null)} />
        {tops.map((t) => {
          const on = value === t.id || t.children.some((s) => s.id === value);
          return (
            <Chip
              key={t.id}
              label={t.children.length ? `${t.name} ▾` : t.name}
              on={on}
              onPress={() => {
                onChange(t.id);
                setOpenTop(t.children.length ? t.id : null);
              }}
            />
          );
        })}
      </View>
      {open && open.children.length ? (
        <View style={styles.subChips} accessibilityLabel={`${open.name} 소분류`}>
          <Chip label={`${open.name} 전체`} on={value === open.id} onPress={() => onChange(open.id)} />
          {open.children.map((s) => (
            <Chip key={s.id} label={s.name} on={value === s.id} onPress={() => onChange(s.id)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

// ± 한 줄. 라벨·힌트 위, 버튼 아래 — 320 폭에서도 들어가게(TimeStepper 와 같은 틀)
function Stepper({ label, text, onDec, onInc, hint }: { label: string; text: string; onDec: () => void; onInc: () => void; hint?: string }) {
  const c = usePalette();
  const btn = (t: string, fn: () => void, a11y: string) => (
    <Pressable onPress={fn} accessibilityRole="button" accessibilityLabel={`${label} ${a11y}`} style={[styles.btn, { backgroundColor: c.soft }]}>
      <Text kind="strong" color="accent">
        {t}
      </Text>
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      <View style={styles.labelRow}>
        <Text kind="sub" color="inkSub">
          {label}
        </Text>
        {hint ? (
          <Text kind="xs" color="accent">
            {hint}
          </Text>
        ) : null}
      </View>
      <View style={styles.row}>
        {btn('−', onDec, '줄이기')}
        <Text kind="body2" num style={styles.value} accessibilityLiveRegion="polite">
          {text}
        </Text>
        {btn('+', onInc, '늘리기')}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingVertical: space.xl, gap: space.m },
  center: { flex: 1, justifyContent: 'center' },
  head: { gap: space.xs },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  input: { borderWidth: 1, borderRadius: radius.m, paddingHorizontal: space.m, paddingVertical: space.s, minHeight: 44 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  subChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, paddingLeft: space.m },
  pickerWrap: { gap: space.s },
  gapTop: { marginTop: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  grow: { flex: 1, gap: 2 },
  stepper: { gap: space.xs },
  labelRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.s, flexWrap: 'wrap' },
  btn: { width: 44, height: 44, borderRadius: radius.s, alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 96, textAlign: 'center' },
  doneCard: { gap: space.m },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.s },
});
