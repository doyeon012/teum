// 13 챌린지 만들기 — 혼자·그룹. GET /categories + GET /weeks/current(틈) + GET /groups → POST /challenges (화면별데이터 13번).
// 틈이 엔진: 목표를 고르는 동안 "이번 주 틈의 12%" 와 "내 틈 기준 2시간 30분~4시간" 이 같이 움직인다. 틈보다 커도 막지 않고 한 줄 경고.
// 수정 모드(?id=): 이름·카테고리·반복·이번 기간 목표만 고치고, 측정·기간·습관은 잠금(새로 만든다). 아래 '끝내기'. ?name= 은 첫 주 추천에서 이름만 채워 옴.
// 그룹(#38): '누구랑'에서 혼자·내 그룹 고르기(?groupId= 로 미리 고름). 남이 만든 그룹 챌린지를 고치면 내 목표만(isOwner false).
// 참여 모드(?join=챌린지): 그룹 챌린지에 내 목표로 들어가기 — 측정·이름은 잠그고 목표만. 초대 링크(?c=)·챌린지 탭 '같이 하기'가 여기로.
// 언제(when_hint, #124): 출퇴근·저녁·주말·아무 때나 — 오늘 화면 '제안 한 줄'이 그 틈에 권함. 월 목표 연결(#37).
import { Redirect, router, type Href, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Chip, Loading, Pressable, Section, TeumRatio, Text, Warn, BackButton } from '@/components/ui';
import {
  ApiError,
  archiveChallenge,
  type ChallengeCard,
  type ChallengeResult,
  createChallenge,
  getCategories,
  getChallenges,
  getGroups,
  getMonthlyGoals,
  getWeek,
  type Group,
  type GroupChallenge,
  joinChallenge,
  patchChallenge,
  setChallengeTarget,
  type TopCategory,
  type Week,
  type MonthlyGoal,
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
  WHEN_LABEL,
  type WhenHint,
} from '@/lib/challenge-draft';
import { FEATURES } from '@/lib/features';
import { inviteUrl, shareInvite } from '@/lib/invite';
import { useSession } from '@/lib/session';
import { minutesKo } from '@/lib/time';
import { radius, space, text } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { usePalette } from '@/lib/use-palette';

const MEASURES: Measure[] = FEATURES.advancedMeasures ? ['time', 'count', 'count_min'] : ['time', 'count']; // 횟수+최소는 덤(#139)
const PERIODS: Period[] = ['week', 'month'];

export default function NewChallengeScreen() {
  const c = usePalette();
  // 앱 제안 '담기'(#35)는 이름 말고도 측정·기간·습관·목표·카테고리를 채워 연다(저장은 사람이)
  const params = useLocalSearchParams<{
    id?: string;
    name?: string;
    groupId?: string;
    join?: string;
    measure?: string;
    period?: string;
    habit?: string;
    target?: string;
    categoryId?: string;
  }>();
  const editId = typeof params.id === 'string' ? params.id : null;
  const joinId = !editId && typeof params.join === 'string' ? params.join : null;
  const cats = useApi((signal) => getCategories(false, signal));
  const groups = useApi((signal) => getGroups(signal));
  const goals = useApi((signal) => getMonthlyGoals('current', signal)); // 이번 달 목표 연결(#37) — 실패하면 칸만 숨김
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
  const list = useApi(
    async (signal) =>
      editId ? ((await getChallenges('current', signal)).challenges.find((x) => x.id === editId) ?? null) : null,
    [editId],
  );

  const { me, hasTimetable } = useSession();
  const authErr = [cats.error, week.error, list.error, groups.error].some(
    (e) => e instanceof ApiError && e.status === 401,
  );
  if (authErr) return <Redirect href="/" />;
  // 그룹 목록은 참여 모드에만 꼭 필요 — 다른 모드는 실패해도 '혼자'로 만들고 고치게(리뷰 11-02)
  const groupsBlock = joinId ? !groups.data : groups.loading;
  if (!cats.data || groupsBlock || week.loading || week.error || list.loading || list.error) {
    const err = cats.error ?? (joinId ? groups.error : null) ?? week.error ?? list.error;
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Loading
            error={err}
            onRetry={() =>
              cats.error ? cats.reload() : groups.error ? groups.reload() : week.error ? week.reload() : list.reload()
            }
          />
        </View>
      </SafeAreaView>
    );
  }
  if (editId && !list.data) return <Redirect href="/challenges" />; // 끝냈거나 남의 것
  // 참여 모드: 내 그룹들의 챌린지 중 그것(그룹 이름과 함께). 없으면(그룹 밖·끝난 챌린지) 챌린지 탭으로
  const myGroups = groups.data ?? [];
  const joinTarget = joinId ? findGroupChallenge(myGroups, joinId) : null;
  if (joinId && !joinTarget)
    return <Redirect href={me?.types === null || hasTimetable === false ? ('/' as Href) : '/challenges'} />;
  const groupId =
    typeof params.groupId === 'string' && myGroups.some((g) => g.id === params.groupId) ? params.groupId : null;
  return (
    <ChallengeForm
      cats={cats.data}
      week={week.data}
      initial={list.data}
      groups={myGroups}
      joinTarget={joinTarget}
      initGroupId={groupId}
      prefillName={typeof params.name === 'string' ? params.name : ''}
      prefill={prefillOf(params)}
      monthGoals={goals.data?.goals ?? []}
    />
  );
}

type JoinTarget = GroupChallenge & { groupName: string };

// 앱 제안 '담기'(#35)로 열 때 채울 값 — 주소 칸이라 하나씩 확인해 아는 값만
type Prefill = { measure?: Measure; period?: Period; isHabit?: boolean; target?: number; categoryId?: string };
function prefillOf(p: {
  measure?: string;
  period?: string;
  habit?: string;
  target?: string;
  categoryId?: string;
}): Prefill {
  const t = Number(p.target);
  return {
    measure: p.measure === 'time' || p.measure === 'count' || p.measure === 'count_min' ? p.measure : undefined,
    period: p.period === 'week' || p.period === 'month' ? p.period : undefined,
    isHabit: p.habit === '1' ? true : undefined,
    target: Number.isInteger(t) && t > 0 ? t : undefined,
    categoryId: typeof p.categoryId === 'string' && /^[0-9a-f-]{36}$/.test(p.categoryId) ? p.categoryId : undefined,
  };
}
function findGroupChallenge(groups: Group[], id: string): JoinTarget | null {
  for (const g of groups) {
    const ch = g.challenges.find((x) => x.id === id);
    if (ch) return { ...ch, groupName: g.name };
  }
  return null;
}

// 입력 상태는 여기서 — 수정 모드면 카드 값으로 시작한다(위에서 다 불러온 뒤 한 번만 만들어지니 effect 가 필요 없다)
function ChallengeForm({
  cats,
  week,
  initial,
  groups,
  joinTarget,
  initGroupId,
  prefillName,
  prefill,
  monthGoals,
}: {
  cats: TopCategory[];
  week: Week | null;
  initial: ChallengeCard | null;
  groups: Group[];
  joinTarget: JoinTarget | null;
  initGroupId: string | null;
  prefillName: string;
  prefill: Prefill;
  monthGoals: MonthlyGoal[];
}) {
  const c = usePalette();
  const { me, hasTimetable } = useSession();
  const edit = initial !== null;
  const join = joinTarget !== null;
  const shape = joinTarget ?? initial; // 측정·기간·습관을 정해 둔 쪽(수정·참여)
  const locked = edit || join; // 기간·습관은 만든 뒤 못 바꿈
  // 재는 법은 아직 안 쓴 혼자 챌린지만 고칠 수 있다(#165 — 서버가 카드에 measureLocked: 그룹 · 기록 · 확정 기간)
  const measureLocked = join || (edit && initial.measureLocked);
  const ownerOnly = join || (edit && !initial.isOwner); // 이름·카테고리·반복·끝내기는 만든 사람만 — 참여자는 내 목표만
  const groupLabel = joinTarget?.groupName ?? initial?.groupName ?? null; // 그룹 챌린지면 그룹 이름
  const init = initial?.myPeriod ?? null;
  const [name, setName] = useState(joinTarget?.name ?? initial?.name ?? prefillName);
  const [categoryId, setCategoryId] = useState<string | null>(initial?.categoryId ?? prefill.categoryId ?? null);
  const [openTop, setOpenTop] = useState<string | null>(null); // 소분류를 펼친 대분류
  const [whenHint, setWhenHint] = useState<WhenHint | null>(
    initial?.whenHint && initial.whenHint in WHEN_LABEL ? (initial.whenHint as WhenHint) : null,
  );
  const [groupId, setGroupId] = useState<string | null>(initGroupId); // 만들기에서 '누구랑' — null 이면 혼자
  const [measure, setMeasure] = useState<Measure>(shape?.measure ?? prefill.measure ?? 'time');
  const [period, setPeriod] = useState<Period>(shape?.period ?? prefill.period ?? 'week');
  const [repeats, setRepeats] = useState(joinTarget?.repeats ?? initial?.repeats ?? true);
  const [isHabit, setIsHabit] = useState(shape?.isHabit ?? prefill.isHabit ?? false);
  const [minutes, setMinutes] = useState(() =>
    init && initial?.measure === 'time'
      ? init.target
      : prefill.measure === 'time' && prefill.target
        ? prefill.target
        : // 처음 값 = 추천 범위 아래 끝(#165 한 바퀴 — '추천 4시간~' 옆에 3시간이 떠 있었음). 시간표가 없으면 3시간
          week
          ? recommendRange(
              periodGapEstimate(shape?.period ?? prefill.period ?? 'week', week.gap.gapMinutes, kstToday()),
            )[0]
          : 180,
  ); // time 목표(분)
  const [count, setCount] = useState(
    init && initial?.measure !== 'time'
      ? init.target
      : prefill.measure && prefill.measure !== 'time' && prefill.target
        ? prefill.target
        : 3,
  ); // count·count_min 목표(회)
  const [minSession, setMinSession] = useState(init?.minSessionMinutes ?? 30); // count_min 1회 최소(분)
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<ChallengeResult | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [shared, setShared] = useState<string | null>(null);
  const [more, setMore] = useState(false); // '자세히' 펼침(#133)
  const [goalId, setGoalId] = useState<string | null>(init?.monthlyGoalId ?? null); // 이번 달 목표 연결(#37, 선택) // 완료 화면 '이 챌린지로 초대' 결과 한 줄

  const today = useMemo(() => kstToday(), []);
  const weekGap = week?.gap.gapMinutes ?? null;
  const periodGap = weekGap === null ? null : periodGapEstimate(period, weekGap, today);
  const target = measure === 'time' ? minutes : count;
  const use = gapUse(measure, isHabit, target, measure === 'count_min' ? minSession : null);
  const percent =
    periodGap === null || (measure === 'count' && !isHabit) || isHabit ? null : percentOfGap(use, periodGap);
  const overGap = periodGap !== null && use > periodGap;
  const range = periodGap === null ? null : recommendRange(periodGap);
  // '자세히' 머리 줄 요약 — 세는 법 · 기간 · 끝나면 · (습관) · (언제) · (카테고리)
  const catName =
    categoryId === null
      ? null
      : (cats.flatMap((t) => [t, ...t.children]).find((x) => x.id === categoryId)?.name ?? null);
  const detailSummary = [
    isHabit ? '습관' : MEASURE_LABEL[measure],
    PERIOD_LABEL[period],
    repeats ? '이어하기' : '끝나면 끝',
    whenHint ? WHEN_LABEL[whenHint] : null,
    catName,
  ]
    .filter(Boolean)
    .join(' · ');

  // 초대로 처음 온 사람은 참여 뒤(또는 참여 화면에서 나가도) 유형·시간표부터(1번이 갈래를 나눔, 11-02 결정·리뷰) — 아니면 챌린지 탭
  const needsOnboarding = me?.types === null || hasTimetable === false;
  const goBack = () =>
    join && needsOnboarding
      ? router.replace('/' as Href)
      : router.canGoBack()
        ? router.back()
        : router.replace('/challenges');
  const afterDone = () => (join && !needsOnboarding ? router.replace('/challenges') : goBack());

  const submit = async (): Promise<boolean> => {
    const trimmed = name.trim();
    if (!trimmed || busy) return false;
    setBusy(true);
    setErr(null);
    try {
      if (joinTarget) {
        setDone(
          await joinChallenge(joinTarget.id, {
            target,
            ...(measure === 'count_min' ? { minSessionMinutes: minSession } : {}),
          }),
        );
        return true;
      }
      if (initial) {
        // 바뀐 칸만 PATCH, 목표는 바뀌었거나 이번 기간 것이 없으면 PUT(그 기간 시작일 = 이번 주 월요일 또는 이번 달 1일)
        const patch: Parameters<typeof patchChallenge>[1] = {};
        if (trimmed !== initial.name) patch.name = trimmed;
        if (categoryId !== initial.categoryId) patch.categoryId = categoryId;
        if (whenHint !== (initial.whenHint ?? null)) patch.whenHint = whenHint;
        if (repeats !== initial.repeats) patch.repeats = repeats;
        const minArg = measure === 'count_min' ? minSession : null;
        // 재는 법을 바꾸면 단위가 바뀌니 새 목표를 같이(서버가 확정 안 된 내 기간 목표를 다 바꾼다, #165)
        if (measure !== initial.measure) {
          patch.measure = measure;
          patch.target = target;
          if (minArg !== null) patch.minSessionMinutes = minArg;
        }
        const ch = Object.keys(patch).length ? await patchChallenge(initial.id, patch) : initial;
        const goalChanged = (init?.monthlyGoalId ?? null) !== goalId;
        const changed = !init || init.target !== target || (init.minSessionMinutes ?? null) !== minArg || goalChanged;
        if (changed) {
          const monday = week?.weekStart ?? kstMondayOf(today);
          const start = period === 'week' ? monday : monthStartOfWeek(monday); // 목록·서버와 같은 '이번 달' 규칙
          setDone(
            await setChallengeTarget(initial.id, start, {
              target,
              ...(minArg !== null ? { minSessionMinutes: minArg } : {}),
              ...(goalChanged ? { monthlyGoalId: goalId } : {}),
            }),
          );
        } else {
          setDone({ challenge: { ...ch, myPeriod: init }, warnings: [], gapMinutes: periodGap });
        }
        return true;
      }
      const res = await createChallenge({
        name: trimmed,
        categoryId,
        whenHint,
        measure,
        period,
        repeats,
        isHabit,
        target,
        ...(groupId ? { scope: 'group' as const, groupId } : {}),
        ...(measure === 'count_min' ? { minSessionMinutes: minSession } : {}),
        ...(goalId ? { monthlyGoalId: goalId } : {}),
      });
      setDone(res);
      return true;
    } catch (e) {
      setErr(
        e instanceof ApiError ? e.message : join ? '참여하지 못했어요' : edit ? '저장하지 못했어요' : '만들지 못했어요',
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  // 고치다 나갈 때 '저장할까요?'(#145) — 처음 값과 지금 값을 한 줄로 비교. 다 만든 뒤(done)엔 안 묻는다
  const snap = JSON.stringify([
    name,
    categoryId,
    whenHint,
    groupId,
    measure,
    period,
    repeats,
    isHabit,
    minutes,
    count,
    minSession,
    goalId,
  ]);
  const [snap0] = useState(snap);
  const guard = useLeaveGuard({
    dirty: !done && snap !== snap0,
    onSave: submit,
    saveLabel: join ? '참여하고 나가기' : edit ? '저장하고 나가기' : '만들고 나가기',
    canSave: !!name.trim() && !(target === 0 && !isHabit),
    title: edit ? '고친 내용을 저장할까요?' : join ? '참여하지 않고 나갈까요?' : '만들던 챌린지를 저장할까요?',
  });

  const end = async () => {
    if (!initial || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await archiveChallenge(initial.id);
      guard.allow(() => router.replace('/challenges'));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '끝내지 못했어요');
      setBusy(false);
    }
  };

  if (done) {
    const p = done.challenge.myPeriod;
    const doneGroup = done.challenge.groupId ? groups.find((g) => g.id === done.challenge.groupId) : undefined;
    const donePct =
      done.gapMinutes && p
        ? percentOfGap(
            gapUse(done.challenge.measure, done.challenge.isHabit, p.target, p.minSessionMinutes),
            done.gapMinutes,
          )
        : null;
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={[styles.pad, styles.center]}>
          <Card tone="ok" style={styles.doneCard}>
            <Text kind="title2">
              ‘{done.challenge.name}’ {join ? '같이 해요' : edit ? '저장했어요' : '만들었어요'}
            </Text>
            <Text kind="sub" color="inkSub">
              {p
                ? `${PERIOD_LABEL[done.challenge.period]} 목표 ${targetText(done.challenge.measure, p.target, p.minSessionMinutes)}`
                : '이미 같이 하고 있어요. 이번 목표는 챌린지 탭에서 정해요'}
            </Text>
            {donePct !== null && !done.challenge.isHabit && done.challenge.measure !== 'count' ? (
              <TeumRatio percent={donePct} />
            ) : null}
            {done.warnings.some((w) => w.code === 'OVER_GAP') ? (
              <Warn>틈보다 큰 목표예요. 그대로 두어도 되고, 정하기 화면에서 줄일 수 있어요</Warn>
            ) : null}
          </Card>
          {doneGroup && !join ? (
            <>
              <Button
                kind="secondary"
                onPress={async () => {
                  const url = inviteUrl(doneGroup.inviteCode, done.challenge.id);
                  const r = await shareInvite(url, doneGroup.name);
                  setShared(
                    r === 'copied'
                      ? '링크를 복사했어요. 받은 사람은 이 챌린지에 바로 목표를 정해요'
                      : r === 'failed'
                        ? url
                        : null,
                  );
                }}
              >
                이 챌린지로 초대 링크 복사
              </Button>
              {shared ? (
                <Text kind="xs" color="inkSub" selectable accessibilityLiveRegion="polite">
                  {shared}
                </Text>
              ) : null}
            </>
          ) : null}
          {/* 새로 만들었으면 다음 손짓을 바로(#165 한 바퀴 — '챌린지 탭으로'만 있어서 처음 쓰는 사람이 기록하는 곳을 몰랐음) */}
          {!join && !edit ? (
            <>
              <Text kind="sub" color="inkSub" style={styles.doneHint}>
                {`기록은 홈에서 ${done.challenge.measure === 'time' ? '+15분' : '+1회'} 한 번이면 돼요`}
              </Text>
              <Button onPress={() => router.replace('/today')}>홈에서 기록하기</Button>
              <Button kind="text" onPress={afterDone}>
                챌린지 탭으로
              </Button>
            </>
          ) : (
            <Button onPress={afterDone}>{join && needsOnboarding ? '내 틈 알아보기' : '챌린지 탭으로'}</Button>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <View>
          <BackButton onPress={goBack} label="챌린지로" />
          <Text kind="title">{join ? '같이 하기' : edit ? '챌린지 고치기' : '챌린지 만들기'}</Text>
          {/* 못 바꾸는 칸 안내 줄은 뺌(11-12 도연) — 잠긴 칩 모양으로 보인다. 같이 하기 · 남의 그룹 챌린지만 한 줄 */}
          {join || ownerOnly ? (
            <Text kind="sub" color="inkSub">
              {join ? `${joinTarget.groupName} · 목표는 각자 정해요` : '그룹 챌린지는 내 목표만 바꿀 수 있어요'}
            </Text>
          ) : null}
        </View>

        {/* 참여·남의 그룹 챌린지: 못 바꾸는 칸을 늘어놓지 않고 요약 한 장 → 바로 내 목표(11-02 ego-lite) */}
        {ownerOnly ? (
          <Card>
            <Text kind="strong">{name}</Text>
            <Text kind="sub" color="inkSub">
              {[
                isHabit ? '습관 · 틈 0분' : MEASURE_LABEL[measure],
                PERIOD_LABEL[period],
                repeats ? '이어하기' : '끝나면 끝',
                `그룹 ${groupLabel ?? ''}`,
              ].join(' · ')}
            </Text>
          </Card>
        ) : null}

        {/* 1 이름 */}
        {!ownerOnly ? (
          <Field title="이름">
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
              style={[
                styles.input,
                text.body,
                styles.inputSize,
                { borderColor: c.track, color: c.ink, backgroundColor: c.surface },
              ]}
            />
          </Field>
        ) : null}
        {/* 4 내 목표 + 틈 기준 — 한 카드 */}
        <Field title="내 목표">
          <Card>
            {measure === 'time' ? (
              <Stepper
                label="시간"
                text={minutesKo(minutes)}
                onDec={() => setMinutes((v) => timeStep(v, -1))}
                onInc={() => setMinutes((v) => timeStep(v, 1))}
                hint={range && !isHabit ? `추천 ${minutesKo(range[0])}~${minutesKo(range[1])}` : undefined}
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
              <View style={[styles.ratio, { borderTopColor: c.line }]}>
                <TeumRatio percent={percent} />
                <Text kind="xs" color="inkSub" num style={styles.grow}>
                  {period === 'week' ? '이번 주 틈' : '이번 달 틈(어림)'} {minutesKo(periodGap ?? 0)} 중{' '}
                  {minutesKo(use)}
                </Text>
              </View>
            ) : isHabit ? (
              <Text kind="xs" color="inkSub">
                습관은 틈에서 안 빼요
              </Text>
            ) : measure === 'count' ? (
              <Text kind="xs" color="inkSub">
                횟수만 세면 틈의 %는 안 나와요
              </Text>
            ) : weekGap === null ? (
              <Text kind="xs" color="inkSub">
                시간표를 넣으면 추천이 보여요
              </Text>
            ) : null}
            {overGap ? <Warn>틈보다 큰 목표예요. 그대로 만들어도 돼요</Warn> : null}
          </Card>
        </Field>

        {/* 누구랑 — 만들 때만 고름(scope 는 못 바꿈). 고친·참여 땐 그룹 이름만 보여 줌 */}
        {!locked ? (
          <Field
            title="누구랑"
            hint={
              groups.length === 0
                ? '같이 하려면 그룹 탭에서 그룹부터 만들어요'
                : groupId
                  ? '목표는 각자 정해요'
                  : undefined
            }
          >
            <View style={styles.chips}>
              <Chip label="혼자" on={groupId === null} onPress={() => setGroupId(null)} />
              {groups.map((g) => (
                <Chip key={g.id} label={g.name} on={groupId === g.id} onPress={() => setGroupId(g.id)} />
              ))}
            </View>
          </Field>
        ) : !ownerOnly && groupLabel ? (
          <Text kind="sub" color="inkSub">
            그룹 · {groupLabel}
          </Text>
        ) : null}

        {/* 자세히(#133) — 카테고리 · 언제 · 월 목표 · 세는 법 · 기간 · 끝나면 · 습관은 기본값이 있어 접어 둔다. 머리 줄 요약은 뺌(11-12) */}
        {!ownerOnly ? (
          <Pressable
            onPress={() => setMore((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: more }}
            accessibilityLabel={`자세히, ${detailSummary}, ${more ? '접기' : '펼치기'}`}
            style={[styles.moreRow, { borderTopColor: c.line, borderBottomColor: more ? 'transparent' : c.line }]}
          >
            <Text kind="strong" style={styles.grow}>
              자세히
            </Text>
            <Text kind="sub" color="inkSub" aria-hidden>
              {more ? '▴' : '▾'}
            </Text>
          </Pressable>
        ) : null}
        {more || ownerOnly ? (
          <>
            {/* 2 카테고리 — 대분류 칩, 누르면 그 밑 소분류 칩이 펼쳐짐. 선택은 하나. 그룹 챌린지는 만든 사람 것이라 참여자에겐 숨김 */}
            {!ownerOnly ? (
              <Field small title="카테고리">
                <CategoryPicker
                  tops={cats}
                  value={categoryId}
                  onChange={setCategoryId}
                  openTop={openTop}
                  setOpenTop={setOpenTop}
                />
              </Field>
            ) : null}

            {/* 언제(#124, 선택) — 그룹 챌린지는 만든 사람 것이라 참여자에겐 숨김 */}
            {!ownerOnly ? (
              <Field small title="언제" hint={whenHint ? '그 시간에 홈에서 권해 줘요' : undefined}>
                <View style={styles.chips}>
                  <Chip small label="아무 때나" on={whenHint === null} onPress={() => setWhenHint(null)} />
                  {(Object.keys(WHEN_LABEL) as WhenHint[]).map((w) => (
                    <Chip small key={w} label={WHEN_LABEL[w]} on={whenHint === w} onPress={() => setWhenHint(w)} />
                  ))}
                </View>
              </Field>
            ) : null}

            {/* 이번 달 목표에 연결(#37, 선택) — 연결하면 이 챌린지 기록이 월 회고에서 그 목표 아래 쌓인다. 참여 화면은 다음 주부터 카드에서 */}
            {FEATURES.monthlyGoals && monthGoals.length && !join ? (
              <Field small title="이번 달 목표" hint={goalId ? '이 시간이 월 목표에 쌓여요' : undefined}>
                <View style={styles.chips}>
                  <Chip small label="연결 안 함" on={goalId === null} onPress={() => setGoalId(null)} />
                  {monthGoals.map((g) => (
                    <Chip small key={g.id} label={g.sentence} on={goalId === g.id} onPress={() => setGoalId(g.id)} />
                  ))}
                </View>
              </Field>
            ) : null}

            {/* 3 측정 · 기간 · 다음에도 · 습관 */}
            {!ownerOnly ? (
              <>
                <Field
                  small
                  title="어떻게 셀까요"
                  hint={
                    measure === 'time'
                      ? '쓴 시간을 다 더해요'
                      : measure === 'count'
                        ? '한 번 할 때마다 1회'
                        : '최소 시간을 넘겨야 1회'
                  }
                >
                  <View style={styles.chips}>
                    {(MEASURES.includes(measure) ? MEASURES : [...MEASURES, measure]).map((m) => (
                      <Chip
                        small
                        key={m}
                        label={MEASURE_LABEL[m]}
                        on={measure === m}
                        onPress={() => setMeasure(m)}
                        fixed={measureLocked && measure === m}
                        disabled={measureLocked && measure !== m}
                      />
                    ))}
                  </View>
                </Field>
                <Field small title="기간">
                  <View style={styles.chips}>
                    {PERIODS.map((p) => (
                      <Chip
                        small
                        key={p}
                        label={PERIOD_LABEL[p]}
                        on={period === p}
                        onPress={() => setPeriod(p)}
                        fixed={locked && period === p}
                        disabled={locked && period !== p}
                      />
                    ))}
                  </View>
                </Field>
                <Field small title="끝나면">
                  <View style={styles.chips}>
                    <Chip small label="다음에도 이어하기" on={repeats} onPress={() => setRepeats(true)} />
                    <Chip small label="끝나면 끝" on={!repeats} onPress={() => setRepeats(false)} />
                  </View>
                </Field>
                {FEATURES.advancedMeasures || isHabit ? (
                  <Field small title="습관" hint="물 마시기처럼 금방 끝나는 일은 틈에서 안 빼요">
                    <View style={styles.chips}>
                      <Chip
                        small
                        label="습관 · 틈 0분"
                        on={isHabit}
                        onPress={() => setIsHabit((v) => !v)}
                        fixed={locked && isHabit}
                        disabled={locked && !isHabit}
                      />
                    </View>
                  </Field>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}

        {err ? (
          <Text kind="sub" color="inkSub" accessibilityLiveRegion="polite">
            {err}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button small onPress={() => void submit()} busy={busy} disabled={!name.trim() || (target === 0 && !isHabit)}>
            {join ? '같이 하기' : edit ? '저장' : '만들기'}
          </Button>
          {edit && initial.isOwner ? (
            confirmEnd ? (
              <Card>
                <Text kind="sub">
                  {initial.scope === 'group'
                    ? '그룹 모두에게서 끝나요. 기록은 남고, 다시 살릴 수는 없어요'
                    : '끝내면 목록에서 사라지고, 기록은 남아요. 다시 살릴 수는 없어요'}
                </Text>
                <View style={styles.rowEnd}>
                  <Button small kind="text" onPress={() => setConfirmEnd(false)} disabled={busy}>
                    취소
                  </Button>
                  <Button small kind="secondary" onPress={() => void end()} busy={busy}>
                    끝내기
                  </Button>
                </View>
              </Card>
            ) : (
              <Button small kind="text" onPress={() => setConfirmEnd(true)} disabled={busy}>
                끝내기
              </Button>
            )
          ) : null}
        </View>
      </ScrollView>
      {guard.dialog}
    </SafeAreaView>
  );
}

// 칸 하나 — 회색 칸 이름 + 내용 + (있으면) 설명 한 줄. 상자 없이 여백으로만 나눔(#133 토스식)
// small = '자세히' 안 칸(11-12 도연 '크기가 좀 크다') — 칸 이름을 작게, 칩도 한 단계 작게(SmallChips)
function Field({
  title,
  hint,
  small,
  children,
}: {
  title: string;
  hint?: string;
  small?: boolean;
  children: ReactNode;
}) {
  const body = (
    <View style={small ? styles.fieldSmall : styles.field}>
      {children}
      {hint ? (
        <Text kind="xs" color="inkSub">
          {hint}
        </Text>
      ) : null}
    </View>
  );
  if (!small) return <Section title={title}>{body}</Section>;
  return (
    <View>
      <Text kind="sub" color="inkSub" style={styles.smallTitle}>
        {title}
      </Text>
      {body}
    </View>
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
      {/* 가로 한 줄로 넘기기(11-12 도연 '위로 쭉 펼치기만') — 소분류도 그 아래 한 줄 */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
        <Chip small label="없음" on={value === null} onPress={() => onChange(null)} />
        {tops.map((t) => {
          const on = value === t.id || t.children.some((s) => s.id === value);
          return (
            <Chip
              small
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
      </ScrollView>
      {open && open.children.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catRow}
          accessibilityLabel={`${open.name} 소분류`}
        >
          <Chip small label={`${open.name} 전체`} on={value === open.id} onPress={() => onChange(open.id)} />
          {open.children.map((s) => (
            <Chip small key={s.id} label={s.name} on={value === s.id} onPress={() => onChange(s.id)} />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

// ± 한 줄. 라벨·힌트 위, 버튼 아래 — 320 폭에서도 들어가게(TimeStepper 와 같은 틀)
function Stepper({
  label,
  text,
  onDec,
  onInc,
  hint,
}: {
  label: string;
  text: string;
  onDec: () => void;
  onInc: () => void;
  hint?: string;
}) {
  const c = usePalette();
  const btn = (t: string, fn: () => void, a11y: string) => (
    <Pressable
      onPress={fn}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${a11y}`}
      style={[styles.btn, { backgroundColor: c.soft }]}
    >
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
        <Text kind="strong" num style={styles.value} accessibilityLiveRegion="polite">
          {text}
        </Text>
        {btn('+', onInc, '늘리기')}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  doneHint: { textAlign: 'center' },
  moreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    minHeight: 52,
    paddingVertical: space.s,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.xxl, gap: space.xl },
  center: { flex: 1, justifyContent: 'center', gap: space.m },
  field: { gap: space.s, paddingTop: space.xs },
  fieldSmall: { gap: space.xs, paddingTop: space.xs },
  smallTitle: { fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    minHeight: 46,
  },
  inputSize: { fontSize: 16 }, // 16 미만이면 iOS 웹에서 확대(mobile-native)
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  catRow: { flexDirection: 'row', gap: space.s, paddingRight: space.m },
  pickerWrap: { gap: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  ratio: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space.s,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: space.s,
    marginTop: space.xs,
  },
  grow: { flex: 1, minWidth: 140 },
  stepper: { gap: space.xs },
  labelRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.s, flexWrap: 'wrap' },
  btn: { width: 40, height: 40, borderRadius: radius.m, alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 96, textAlign: 'center' },
  doneCard: { gap: space.m },
  actions: { gap: space.s },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.s },
});
