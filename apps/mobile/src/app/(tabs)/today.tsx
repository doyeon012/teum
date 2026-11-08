// 9 오늘(홈) — GET /today 한 장(화면별데이터 9번). 앱을 열면 바로 여기, 3초 안에 기록하고 닫는다.
// (11-07 #131) 위(스크롤): 날짜·틈 · 비는 시간 한 줄 띠 · 진행. 아래(탭 바로 위 고정): 기록 줄 [챌린지 ▾] +15 +30 +60 ▶ + 작은 줄(방금 끝 · +5분).
// 오늘 틈 + 남은 틈 + 연속 → 제안 한 줄 → 진행 3개(+접힘) → 챌린지 고르기 → +5/+15/+30/+60 · 방금 끝(횟수면 +1/+2/+3) → 토스트 되돌리기.
// 빈 상태(19번): 시간표 없음 → 3번, 챌린지 없음 → 챌린지 탭. 고치기(10번 시트)는 토스트 '고치기' 또는 진행 카드 → 이번 주 기록 목록 → 한 줄.
// 타이머: 기록 카드 맨 아래 줄(▶ 타이머 / 진행 중 · 끝), 6시간 넘게 켜져 있으면 24번 시트. 켜져 있어도 +N분은 막지 않는다(10-26).
// 목표 조정(11번, #33): /today 의 adjustment 가 있으면 그 제안마다 한 번 시트가 뜨고, 닫으면 '목표 맞춰볼까요?' 카드로 남는다.
// 쉬어가는 주(#34): 진행 카드 맨 위에 '이번 주는 쉬어가요 · 다시 시작', 주 챌린지 진행은 숨김(달 챌린지는 줄인 목표로 그대로). 기록은 그대로.
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdjustSheet } from '@/components/adjust-sheet';
import { RecordEditSheet } from '@/components/record-edit-sheet';
import { RestBanner } from '@/components/rest-week';
import { TimerRow } from '@/components/timer-row';
import { TodayGaps } from '@/components/today-gaps';
import { TodayRecords } from '@/components/today-records';
import { TimerStaleSheet } from '@/components/timer-stale-sheet';
import { Button, Card, Chip, Empty, Loading, Pressable, ProgressBar, Text, Toast } from '@/components/ui';
import { ApiError } from '@/lib/api';
import {
  createRecord,
  deleteRecord,
  getRecords,
  getToday,
  pendingRecords,
  startTimer,
  stopTimer,
  subscribeQueue,
  takeRejectedNotice,
  type RecordItem,
  type TodayChallenge,
} from '@/lib/records';
import { elapsedMs, MIN_KEEP_MS, STALE_MS } from '@/lib/timer';
import { clockKo, minutesKo, spanKo } from '@/lib/time';
import { radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

const TIME_OPTIONS = [15, 30, 60].map((v) => ({ label: `+${v}`, a11y: `${v}분`, value: v })); // +5분은 아래 작은 줄
const COUNT_OPTIONS = [1, 2, 3].map((v) => ({ label: `+${v}회`, a11y: `${v}회`, value: v }));
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

// 조정 제안(주 + 그때 틈 + 이유) — 탭을 오가도 같은 제안은 한 번만 저절로 뜬다
const shownAdjust = new Set<string>(); // 이미 닫은 조정 제안

function dateText(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${WEEKDAY[d.getUTCDay()]}요일`;
}

export default function TodayScreen() {
  const c = usePalette();
  const today = useApi((signal) => getToday(signal));
  const [picked, setPicked] = useState<string | null>(null); // 고른 챌린지(없으면 마지막 기록 것)
  const [showAll, setShowAll] = useState(false);
  const [pickOpen, setPickOpen] = useState(false); // 기록 줄의 챌린지 고르기 펼침
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // 두 번 탭이 같은 렌더 안에 들어와도 한 번만(리뷰 10-26)
  const [toast, setToast] = useState<{ text: string; recordId: string | null; pendingId?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [openList, setOpenList] = useState<string | null>(null); // 기록 목록을 펼친 챌린지
  const [editing, setEditing] = useState<RecordItem | null>(null); // 10번 시트
  const [listKey, setListKey] = useState(0); // 저장·삭제 뒤 펼친 목록 다시
  const [staleManual, setStaleManual] = useState<{ id: string; elapsed: number } | null>(null); // '끝'을 눌렀는데 6시간 넘음 → 24번
  const [staleDismissed, setStaleDismissed] = useState<string | null>(null); // 열자마자 뜬 24번을 닫은 타이머(같은 타이머엔 다시 안 띄움)

  const [adjOpen, setAdjOpen] = useState(false);
  // 다른 탭에서 챌린지를 바꾸고 돌아오면 다시
  const focused = useRef(false);
  const { reload } = today;
  // 올리기 전 기록 수(⏳). 다 올라가 0 이 되면 서버 숫자로 다시. 뒤에서 거절된 기록은 한 줄로 알림(23번, #25)
  const pending = useSyncExternalStore(subscribeQueue, pendingRecords, pendingRecords);
  const wasPending = useRef(pending);
  useEffect(() => {
    if (wasPending.current > 0 && pending === 0) reload();
    wasPending.current = pending;
  }, [pending, reload]);
  useEffect(
    () =>
      subscribeQueue(() => {
        const n = takeRejectedNotice();
        if (n) setErr(n.message);
      }),
    [],
  );
  const adj = today.data && !today.data.offline ? (today.data.adjustment ?? null) : null;
  const adjKey = adj ? `${today.data?.weekStart}:${adj.gapMinutes}:${adj.reason}` : null;
  // 처음 보는 제안이면 저절로 열림. 닫으면 그 제안은 '본 것'(탭을 오가도 다시 안 뜨고 카드로 남음)
  const adjShown = adjOpen || (adjKey !== null && !shownAdjust.has(adjKey));
  const closeAdj = () => {
    if (adjKey) shownAdjust.add(adjKey);
    setAdjOpen(false);
  };
  useFocusEffect(
    useCallback(() => {
      if (focused.current) reload();
      focused.current = true;
    }, [reload]),
  );

  if (today.error instanceof ApiError && today.error.status === 401) return <Redirect href="/" />;
  if (!today.data) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Text kind="title">오늘</Text>
          <Loading error={today.error} onRetry={today.reload} />
        </View>
      </SafeAreaView>
    );
  }
  const d = today.data;
  if (d.empty) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Text kind="title">{dateText(d.date)}</Text>
          {d.empty === 'no_timetable' ? (
            <Empty
              title="시간표를 먼저 넣어요"
              body="시간표가 있어야 오늘 틈이 나와요"
              action={{ label: '시간표 넣기', onPress: () => router.push('/timetable') }}
            />
          ) : (
            <Empty
              title="아직 정한 챌린지가 없어요"
              body={
                d.todayGapMinutes !== null
                  ? `오늘 틈 ${minutesKo(d.todayGapMinutes)}. 이 중 얼마를 쓸지 정해 보세요`
                  : undefined
              }
              action={{ label: '챌린지 정하기', onPress: () => router.navigate('/week') }}
            />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const current = d.challenges.find((x) => x.id === (picked ?? d.lastChallengeId)) ?? d.challenges[0];
  const resting = d.isRest === true; // 옛 캐시(오프라인)엔 칸이 없을 수 있어서
  const shown = resting ? d.challenges.filter((x) => x.period !== 'week') : d.challenges;
  const top = showAll ? shown : shown.slice(0, 3);
  const rest = shown.length - 3;

  const record = async (body: { minutes?: number; qty?: number }) => {
    if (!current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr(null);
    try {
      const out = await createRecord({ challengeId: current.id, ...body });
      if (out.kind === 'queued') {
        setToast({ text: `${current.name} 저장했어요 · 연결되면 올릴게요`, recordId: null, pendingId: out.clientEventId });
        reload();
        return;
      }
      const res = out.result;
      const overlap = res.warnings.some((w) => w.code === 'OVERLAP');
      const late = res.warnings.some((w) => w.code === 'LATE_FOR_FINALIZED');
      const isCountNow = current.measure !== 'time' || current.isHabit;
      const label = isCountNow ? `${res.record.qty}회` : minutesKo(res.record.minutes); // 서버가 저장한 값으로(방금 끝 추정과 어긋나지 않게)
      setToast({
        text: `${current.name} ${label} 기록했어요${overlap ? ' · 겹치는 기록이 있어요' : ''}${late ? ' · 이미 확정된 기간이라 점수에는 안 들어가요' : ''}`,
        recordId: res.record.id,
      });
      reload();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '기록하지 못했어요');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  // 토스트 '고치기': 방금 저장한 기록을 목록에서 찾아 시트로
  const editLast = async () => {
    const id = toast?.recordId;
    setToast(null);
    if (!id) return;
    try {
      const list = await getRecords('current');
      const item = list.records.find((r) => r.id === id);
      if (item) setEditing(item);
      else setErr('기록을 찾지 못했어요');
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '기록을 찾지 못했어요');
    }
  };
  const afterEdit = (text: string) => {
    setEditing(null);
    setToast({ text, recordId: null });
    setListKey((k) => k + 1);
    reload();
  };
  const undo = async () => {
    const id = toast?.recordId;
    const pendingId = toast?.pendingId;
    setToast(null);
    if (!id && !pendingId) return;
    try {
      await deleteRecord(id ?? { clientEventId: pendingId! });
      reload();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '되돌리지 못했어요');
    }
  };

  // 타이머 시작: 서버 시각으로. 다른 기기에서 켠 게 있으면 409 → 다시 불러와 그 '진행 중'을 보여 준다.
  const start = async () => {
    if (!current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr(null);
    try {
      await startTimer(current.id);
    } catch (e) {
      setErr(
        e instanceof ApiError && e.code === 'TIMER_RUNNING'
          ? '이미 켜진 타이머가 있어요'
          : e instanceof ApiError
            ? e.message
            : '연결되면 켤 수 있어요', // 타이머 시작만은 온라인에서(코드설계 2-2)
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
      reload();
    }
  };
  // 타이머 끝: 6시간 넘게 켜져 있었으면 바로 끄지 않고 24번(끄는 걸 잊었을 가능성이 커서)
  const stop = async () => {
    const t = d.timer;
    if (!t || busyRef.current) return;
    // 누르는 순간 다시 잰다 — 줄의 1초 갱신은 백그라운드·숨은 탭에서 멈춰 옛 값일 수 있음(리뷰 11-02: 2시간 타이머가 1분 미만으로 지워질 뻔)
    const elapsed = elapsedMs(t.startedAt, d.offsetMs, Date.now());
    if (elapsed >= STALE_MS) {
      setStaleManual({ id: t.id, elapsed });
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setErr(null);
    try {
      // 1분 안 되게 켰다 끈 건 실수로 보고 지운다(폰만 판단 — 서버는 0분도 받음, 11-02)
      if (elapsed < MIN_KEEP_MS) {
        await deleteRecord(t.id);
        setToast({ text: '1분 안 돼서 안 남겼어요', recordId: null });
        return;
      }
      const out = await stopTimer(t.id);
      if (out.kind === 'queued') {
        setToast({ text: `${t.challengeName} 끝냈어요 · 연결되면 올릴게요`, recordId: null });
        reload();
        return;
      }
      const res = out.result;
      if (res.duplicate) setToast({ text: '다른 기기에서 이미 껐어요', recordId: null });
      else {
        const overlap = res.warnings.some((w) => w.code === 'OVERLAP');
        const late = res.warnings.some((w) => w.code === 'LATE_FOR_FINALIZED');
        setToast({
          text: `${t.challengeName} ${minutesKo(res.record.minutes)} 기록했어요${overlap ? ' · 겹치는 기록이 있어요' : ''}${late ? ' · 이미 확정된 기간이라 점수에는 안 들어가요' : ''}`,
          recordId: res.record.id,
        });
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === 'TIMER_TOO_LONG') setStaleManual({ id: t.id, elapsed });
      else
        setErr(
          e instanceof ApiError && e.code === 'NOT_FOUND'
            ? '다른 기기에서 지운 타이머예요'
            : e instanceof ApiError
              ? e.message
              : '타이머를 끄지 못했어요',
        );
    } finally {
      busyRef.current = false;
      setBusy(false);
      reload();
    }
  };
  // 24번: 열었을 때 6시간 넘게 켜져 있으면 먼저 뜬다(닫으면 그 타이머엔 다시 안 뜸 — '끝'을 누르면 다시)
  const loadedElapsed = d.timer ? elapsedMs(d.timer.startedAt, d.offsetMs, d.fetchedAt) : 0;
  const stale =
    d.timer && staleManual?.id === d.timer.id
      ? { timer: d.timer, elapsed: staleManual.elapsed }
      : d.timer && loadedElapsed >= STALE_MS && staleDismissed !== d.timer.id
        ? { timer: d.timer, elapsed: loadedElapsed }
        : null;
  const closeStale = () => {
    setStaleManual(null);
    if (d.timer) setStaleDismissed(d.timer.id);
  };
  const afterStale = (text: string, recordId: string | null) => {
    closeStale();
    setToast({ text, recordId });
    setListKey((k) => k + 1);
    reload();
  };

  const isCount = current && (current.measure !== 'time' || current.isHabit);
  const justEnded = current && !isCount ? `방금 끝 · ${minutesKo(current.estimateMinutes)}` : null;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={styles.body}>
      <ScrollView contentContainerStyle={styles.pad}>
        {/* 1 오늘 틈 + 연속 */}
        <View style={styles.head}>
          <Text kind="title">{dateText(d.date)}</Text>
          {d.offline || pending > 0 ? (
            <Text kind="xs" color="inkSub" num accessibilityLiveRegion="polite">
              {d.offline ? '연결 안 됨 · 마지막으로 본 화면이에요' : ''}
              {d.offline && pending > 0 ? ' · ' : ''}
              {pending > 0 ? `⏳ 올리기 전 기록 ${pending}개 · 연결되면 올릴게요` : ''}
            </Text>
          ) : null}
        </View>

        {/* 오늘 틈 큰 숫자 + 비는 시간 띠(#96) — 한 카드(#131) */}
        {/* 요약 한 카드(토스식, #131): 오늘 틈 · 이번 주 남은 틈 · 연속 · 비는 시간 띠 */}
        <Card>
          <View style={styles.sumRow}>
            <View style={styles.grow}>
              <Text kind="sub" color="inkSub">
                오늘 틈
              </Text>
              <Text kind="title" num>
                {minutesKo(d.todayGapMinutes ?? 0)}
              </Text>
            </View>
            <View style={styles.sumRight}>
              <Text kind="xs" color="inkSub" num>
                이번 주 남은 {minutesKo(d.weekRemainingMinutes ?? 0)}
              </Text>
              {d.streakWeeks > 0 ? (
                <Text kind="xs" color="accent" num>
                  {d.streakWeeks}주 연속
                </Text>
              ) : null}
            </View>
          </View>
          <TodayGaps pieces={d.todayPieces ?? []} date={d.date} offsetMs={d.offsetMs} />
        </Card>

        {/* 회고 진입 — 일요일 저녁엔 이번 주, 그 뒤엔 안 닫은 지난주부터(15번) */}
        {d.reviewPrompt ? (
          <Pressable
            onPress={() => router.push({ pathname: '/review', params: { week: d.reviewPrompt?.week } })}
            accessibilityRole="button"
            style={[styles.prompt, { backgroundColor: c.surface, borderColor: c.cardBorder }]}
          >
            <Text kind="strong" style={styles.grow}>
              {d.reviewPrompt.kind === 'this' ? '이번 주 돌아보기' : '지난주 회고부터 할까요?'}
            </Text>
            <Text kind="sub" color="accent">
              보기 ›
            </Text>
          </Pressable>
        ) : null}

        {/* 11 목표 조정 — 시트를 닫았으면 여기서 다시 */}
        {adj && !adjShown ? (
          <Pressable
            onPress={() => setAdjOpen(true)}
            accessibilityRole="button"
            style={[styles.prompt, { backgroundColor: c.surface, borderColor: c.cardBorder }]}
          >
            <Text kind="strong" style={styles.grow}>
              이번 주 목표 맞춰볼까요?
            </Text>
            <Text kind="sub" color="accent">
              보기 ›
            </Text>
          </Pressable>
        ) : null}

        {/* 2 제안 한 줄 — 지금 틈 구간에 '언제'로 걸린 챌린지가 있을 때만 */}
        {d.suggestion ? (
          <Text kind="sub" color="inkSub">
            {d.suggestion}
          </Text>
        ) : null}

        {/* 3 진행률 — 오늘 할 만한 것 3개, 나머지 접힘. 쉬는 주면 맨 위에 한 줄 + 주 챌린지는 숨김 */}
        <Card>
          <Text kind="sub" color="inkSub">
            이번 주 진행
          </Text>
          {resting ? <RestBanner onChanged={today.reload} /> : null}
          {top.map((ch, i) => (
            <View key={ch.id} style={i > 0 ? [styles.divider, { borderTopColor: c.line }] : undefined}>
              <ProgressRow
                ch={ch}
                open={openList === ch.id}
                onPress={() => setOpenList(openList === ch.id ? null : ch.id)}
              />
              {openList === ch.id ? (
                <RecordsList
                  challengeId={ch.id}
                  listKey={listKey}
                  isCount={ch.measure !== 'time' || ch.isHabit}
                  onPick={setEditing}
                />
              ) : null}
            </View>
          ))}
          {rest > 0 ? (
            <Button kind="text" onPress={() => setShowAll((v) => !v)}>
              {showAll ? '접기' : `나머지 ${rest}개 ⌄`}
            </Button>
          ) : null}
        </Card>

        {/* 오늘 기록(#131) — 기록하면 바로 여기 쌓임, 누르면 10번 */}
        <TodayRecords date={d.date} reloadKey={`${d.fetchedAt}:${listKey}`} onPick={setEditing} />

      </ScrollView>
      <Toast
        message={toast?.text ?? null}
        nonce={toast?.recordId ?? toast?.pendingId ?? null}
        action={toast?.recordId || toast?.pendingId ? '되돌리기' : undefined}
        onAction={() => void undo()}
        action2={toast?.recordId ? '고치기' : undefined}
        onAction2={() => void editLast()}
        onDismiss={() => setToast(null)}
      />
      </View>

      {/* 4·5·6 기록 줄 — 탭 바로 위 고정(#131). 타이머가 켜져 있으면 그 줄이 맨 위 */}
      <View style={[styles.dock, { backgroundColor: c.surface, borderTopColor: c.line }]}>
        {d.timer ? (
          <TimerRow
            timer={d.timer}
            offsetMs={d.offsetMs}
            canStart={false}
            busy={busy}
            onStart={() => undefined}
            onStop={() => void stop()}
          />
        ) : null}
        {pickOpen && d.challenges.length > 1 ? (
          <View style={styles.chips}>
            {d.challenges.map((ch) => (
              <Chip
                key={ch.id}
                label={ch.name}
                on={current?.id === ch.id}
                onPress={() => {
                  setPicked(ch.id);
                  setPickOpen(false);
                }}
              />
            ))}
          </View>
        ) : null}
        <View style={styles.dockRow}>
          <Pressable
            onPress={() => setPickOpen((v) => !v)}
            disabled={d.challenges.length < 2}
            accessibilityRole="button"
            accessibilityState={{ expanded: pickOpen }}
            accessibilityLabel={`기록할 챌린지 ${current?.name ?? ''}${d.challenges.length > 1 ? ', 바꾸기' : ''}`}
            style={[styles.pick, { backgroundColor: c.accent }]}
          >
            <Text kind="strong" color="onAccent" numberOfLines={1} style={styles.pickText}>
              {current?.name ?? ''}
            </Text>
            {d.challenges.length > 1 ? (
              <Text kind="xs" color="onAccent" aria-hidden>
                {pickOpen ? '▴' : '▾'}
              </Text>
            ) : null}
          </Pressable>
          {current
            ? (isCount ? (current.isHabit ? COUNT_OPTIONS.slice(0, 1) : COUNT_OPTIONS) : TIME_OPTIONS).map((o) => (
                <Pressable
                  key={o.label}
                  onPress={() => void (isCount ? record({ qty: o.value }) : record({ minutes: o.value }))}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`${current.name} ${o.a11y} 기록`}
                  style={[styles.add, { backgroundColor: c.soft, opacity: busy ? 0.5 : 1 }]}
                >
                  <Text kind="strong" color="accent" num>
                    {o.label}
                  </Text>
                </Pressable>
              ))
            : null}
          {!d.timer && current && current.measure !== 'count' && !current.isHabit ? (
            <Pressable
              onPress={() => void start()}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={`${current.name} 타이머 시작`}
              style={[styles.add, styles.timerBtn, { borderColor: c.line }]}
            >
              <Text kind="strong" color="accent" aria-hidden>
                ▶
              </Text>
            </Pressable>
          ) : null}
        </View>
        {justEnded ? (
          <View style={styles.subRow}>
            <Pressable
              onPress={() => void record({})}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={`${justEnded} 기록`}
              hitSlop={6}
              style={styles.small}
            >
              <Text kind="sub" color="accent" num>
                {justEnded} 기록
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void record({ minutes: 5 })}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={`${current?.name ?? ''} 5분 기록`}
              hitSlop={6}
              style={styles.small}
            >
              <Text kind="sub" color="inkSub" num>
                +5분
              </Text>
            </Pressable>
          </View>
        ) : null}
        {err ? (
          <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
            {err}
          </Text>
        ) : null}
      </View>
      {/* 시트는 한 번에 하나 — 6시간 넘은 타이머(24번)를 먼저, 목표 조정은 그 뒤(#133 점검: 두 시트가 겹쳐 뜸) */}
      {adj && adjShown && !stale ? (
        <AdjustSheet
          adjustment={adj}
          onClose={closeAdj}
          onDone={(note) => {
            closeAdj();
            setToast({ text: note, recordId: null });
            today.reload();
          }}
        />
      ) : null}
      {editing ? (
        <RecordEditSheet
          key={editing.id}
          record={editing}
          challenges={d.challenges}
          today={d.date}
          weekStart={d.weekStart}
          onClose={() => setEditing(null)}
          onSaved={afterEdit}
          onConflict={() => setListKey((k) => k + 1)}
        />
      ) : null}
      {stale ? (
        <TimerStaleSheet
          key={stale.timer.id}
          timer={stale.timer}
          elapsed={stale.elapsed}
          today={d.date}
          weekStart={d.weekStart}
          onClose={closeStale}
          onDone={afterStale}
        />
      ) : null}
    </SafeAreaView>
  );
}

// "독서 1h 40m / 3h" + 바. 횟수는 "3 / 5회". 목표 없으면 바 없이 "목표 없음". 누르면 이번 주 기록 목록이 아래 펼쳐진다(→ 10번).
function ProgressRow({ ch, open, onPress }: { ch: TodayChallenge; open: boolean; onPress: () => void }) {
  const isCount = ch.measure !== 'time' || ch.isHabit;
  const fmt = (n: number) => (isCount ? `${n}회` : minutesKo(n));
  const ratio = ch.target ? ch.progress / ch.target : 0;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${ch.name} ${ch.target ? `${fmt(ch.progress)} / ${fmt(ch.target)}` : fmt(ch.progress)}, 이번 주 기록 ${open ? '접기' : '보기'}`}
      style={styles.progress}
    >
      <View style={styles.progressHead}>
        <Text kind="strong" numberOfLines={1} style={styles.grow}>
          {ch.name}
        </Text>
        <Text kind="sub" color="inkSub" num>
          {ch.target ? `${fmt(ch.progress)} / ${fmt(ch.target)}` : `${fmt(ch.progress)} · 목표 없음`}
        </Text>
        <Text kind="sub" color="inkSub" aria-hidden>
          {open ? '▴' : '▾'}
        </Text>
      </View>
      {ch.target ? (
        <View accessible={false} importantForAccessibility="no-hide-descendants">
          <ProgressBar ratio={ratio} />
        </View>
      ) : null}
      {ch.target ? (
        <Text kind="xs" color={ch.progress >= ch.target ? 'ok' : 'inkSub'} num>
          {ch.progress >= ch.target ? '다 채웠어요' : `${fmt(ch.target - ch.progress)} 남음`}
        </Text>
      ) : null}
    </Pressable>
  );
}

// 이번 주 그 챌린지 기록 목록 — "07:42–08:12 · 30분", 횟수는 "08:12 · 2회". 한 줄 누르면 10번 시트.
function RecordsList({
  challengeId,
  listKey,
  isCount,
  onPick,
}: {
  challengeId: string;
  listKey: number;
  isCount: boolean;
  onPick: (r: RecordItem) => void;
}) {
  const c = usePalette();
  const list = useApi((signal) => getRecords('current', challengeId, signal), [challengeId, listKey]);
  if (!list.data) {
    return (
      <Text kind="xs" color="inkSub" style={styles.listPad}>
        {list.error ? '기록을 불러오지 못했어요' : '불러오는 중…'}
      </Text>
    );
  }
  if (list.data.records.length === 0) {
    return (
      <Text kind="xs" color="inkSub" style={styles.listPad}>
        이번 주 기록이 아직 없어요
      </Text>
    );
  }
  return (
    <View style={[styles.listPad, { borderLeftColor: c.line }]}>
      {list.data.records.map((r) => (
        <Pressable
          key={r.id}
          onPress={() => onPick(r)}
          accessibilityRole="button"
          accessibilityLabel={`${clockKo(r.endedAt)} 기록 고치기`}
          style={styles.recordRow}
        >
          <Text kind="sub" num style={styles.grow}>
            {isCount
              ? `${clockKo(r.endedAt)} · ${r.qty}회`
              : `${spanKo(r.startedAt, r.endedAt)} · ${minutesKo(r.minutes)}`}
            {r.overlapIds.length ? ' · 겹침' : ''}
          </Text>
          <Text kind="xs" color="accent">
            고치기 ›
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingVertical: space.xl, gap: space.m, paddingBottom: space.xxl },
  body: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  sumRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.s },
  sumRight: { alignItems: 'flex-end', paddingBottom: 4 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  head: { gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  progress: { gap: space.xs, paddingVertical: space.s },
  progressHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  grow: { flex: 1 },
  listPad: { marginLeft: space.s, paddingLeft: space.m, borderLeftWidth: 2, gap: 2 },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 40 },
  prompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    borderWidth: 1,
    borderRadius: 16,
    padding: space.l,
    minHeight: 56,
  },
  dock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.l,
    paddingTop: space.s,
    paddingBottom: space.xs,
    gap: space.s,
  },
  dockRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 40,
    maxWidth: 112,
    flexShrink: 1,
    paddingHorizontal: space.m,
    borderRadius: radius.m,
  },
  pickText: { flexShrink: 1 },
  add: { flex: 1, minWidth: 40, minHeight: 40, borderRadius: radius.m, alignItems: 'center', justifyContent: 'center' },
  timerBtn: { flex: 0, width: 40, borderWidth: 1 },
  subRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  small: { minHeight: 32, justifyContent: 'center' },
});
