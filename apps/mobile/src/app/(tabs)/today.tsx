// 9 오늘(홈) — GET /today 한 장(화면별데이터 9번). 앱을 열면 바로 여기, 3초 안에 기록하고 닫는다.
// (#147 시안 v2) 날짜 → 지금 틈 카드 → 지금 하기 좋은 것 4줄 → 오늘 기록(최근 3줄 + 전체 시트, #165) → 알림 한 줄(맨 아래). 아래 기록 줄: [챌린지 ▾] +15 +30 ⋯(타이머 시작 · 시각 넣어 기록 — 길이 버튼은 바깥에만, #165 2차).
// 오늘 틈 + 남은 틈 + 연속 → 제안 한 줄 → 진행 3개(+접힘) → 챌린지 고르기 → +5/+15/+30/+60 · 방금 끝(횟수면 +1/+2/+3) → 토스트 되돌리기.
// 빈 상태(19번): 시간표 없음 → 3번, 챌린지 없음 → 챌린지 탭. 고치기(10번 시트)는 토스트 '고치기' 또는 진행 카드 → 이번 주 기록 목록 → 한 줄.
// 타이머: 기록 카드 맨 아래 줄(▶ 타이머 / 진행 중 · 끝), 6시간 넘게 켜져 있으면 24번 시트. 켜져 있어도 +N분은 막지 않는다(10-26).
// 목표 조정(11번, #33): /today 의 adjustment 가 있으면 그 제안마다 한 번 시트가 뜨고, 닫으면 '목표 맞춰볼까요?' 카드로 남는다.
// 쉬어가는 주(#34): 진행 카드 맨 위에 '이번 주는 쉬어가요 · 다시 시작', 주 챌린지 진행은 숨김(달 챌린지는 줄인 목표로 그대로). 기록은 그대로.
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdjustSheet } from '@/components/adjust-sheet';
import { RecordAtSheet } from '@/components/record-at-sheet';
import { RecordEditSheet } from '@/components/record-edit-sheet';
import { minutesInPiece } from '@/lib/today-gaps';
import { RestBanner } from '@/components/rest-week';
import { TimerRow } from '@/components/timer-row';
import { HomeNowList, isCountCh, soft } from '@/components/home-now-list';
import { TodayNow, useNowPiece } from '@/components/today-now';
import { TimerStaleSheet } from '@/components/timer-stale-sheet';
import { HomeTour, tourSeen, useTourTarget } from '@/components/home-tour';
import { Chip, Empty, Loading, Pressable, Sheet, Text, Toast } from '@/components/ui';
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
import { homePicks } from '@/lib/home-picks';
import { elapsedMs, MIN_KEEP_MS, STALE_MS } from '@/lib/timer';
import { clockKo, minutesKo, spanKo } from '@/lib/time';
import { radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { useSession } from '@/lib/session';
import { useEdge, useLook, usePalette } from '@/lib/use-palette';
import { useTheme } from '@/lib/theme-context';

// 기록 줄 빠른 버튼 둘(시간). 횟수는 +3회가 ⋯ 안에(#147)
const timeOptions = (vals: readonly number[]) => vals.map((v) => ({ label: `+${v}분`, a11y: `${v}분`, value: v }));
const COUNT_OPTIONS = [1, 2, 3].map((v) => ({ label: `+${v}회`, a11y: `${v}회`, value: v }));

// 기록 끝 시각의 KST 날짜
const kstDate = (iso: string) => new Date(Date.parse(iso) + 9 * 3_600_000).toISOString().slice(0, 10);
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

// 조정 제안(주 + 그때 틈 + 이유) — 탭을 오가도 같은 제안은 한 번만 저절로 뜬다
const shownAdjust = new Set<string>(); // 이미 닫은 조정 제안

function dateText(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${WEEKDAY[d.getUTCDay()]}요일`;
}

export default function TodayScreen() {
  const c = usePalette();
  const look = useLook(); // 간격 설정이 화면 양옆 · 칸 사이도(#161)
  const edge = useEdge(); // 직접 그린 흰 상자도 카드 테두리(#156)
  const k = useLook();
  const { quickValues } = useTheme(); // 빠른 기록 단위(#155)
  const { me } = useSession(); // 머리 둘째 줄 닉네임(#163)
  const today = useApi((signal) => getToday(signal));
  // 첫 홈 둘러보기(#165) — 챌린지가 있는 홈에 처음 왔을 때 한 번. 설정에서 '다시 보기'를 누르고 오면 다시(포커스마다 확인)
  const nowRef = useTourTarget('now');
  const pickRef = useTourTarget('pick');
  const dockRef = useTourTarget('dock');
  const [tourOn, setTourOn] = useState(false);
  const tourReady = !!me && !!today.data && !today.data.empty && today.data.challenges.length > 0;
  useFocusEffect(
    useCallback(() => {
      if (tourReady && me && !tourSeen(me.id)) setTourOn(true);
    }, [tourReady, me]),
  );
  const [picked, setPicked] = useState<string | null>(null); // 고른 챌린지(없으면 마지막 기록 것)
  const [pickOpen, setPickOpen] = useState(false); // 기록 줄의 챌린지 고르기 펼침
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // 두 번 탭이 같은 렌더 안에 들어와도 한 번만(리뷰 10-26)
  const [toast, setToast] = useState<{ text: string; recordId: string | null; pendingId?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [openCh, setOpenCh] = useState<TodayChallenge | null>(null); // 이번 주 기록 시트를 연 챌린지
  const [todayOpen, setTodayOpen] = useState(false); // 오늘 기록 시트
  const [moreOpen, setMoreOpen] = useState(false); // 기록 줄 ⋯
  const [atOpen, setAtOpen] = useState(false); // ⋯ → 시각 넣어 기록
  const [editing, setEditing] = useState<RecordItem | null>(null); // 10번 시트
  const [listKey, setListKey] = useState(0); // 저장·삭제 뒤 펼친 목록 다시
  const [staleManual, setStaleManual] = useState<{ id: string; elapsed: number } | null>(null); // '끝'을 눌렀는데 6시간 넘음 → 24번
  const [staleDismissed, setStaleDismissed] = useState<string | null>(null); // 열자마자 뜬 24번을 닫은 타이머(같은 타이머엔 다시 안 띄움)

  const [adjOpen, setAdjOpen] = useState(false);
  // 다른 탭에서 챌린지를 바꾸고 돌아오면 다시
  const focused = useRef(false);
  const { reload } = today;
  const nowPiece = useNowPiece(today.data?.todayPieces ?? [], today.data?.date ?? '', today.data?.offsetMs ?? 0);
  // 오늘 기록 한 줄(#147) — /today 를 다시 읽을 때마다 같이
  const recs = useApi((signal) => getRecords('current', undefined, signal), [listKey, today.data?.fetchedAt]);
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
        <View style={[styles.pad, { paddingHorizontal: look.gutter, gap: look.gap }]}>
          {/* 빈 홈도 같은 머리(#165 한 바퀴) — 설정 입구는 이 톱니 하나라, 챌린지 0개일 때 빠지면 새 사용자가 설정에 못 갔다 */}
          <HomeHead date={d.date} nickname={me?.nickname ?? ''} streak={d.streakWeeks ?? 0} />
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
              // 바로 만들기 화면으로(#165 — 전엔 챌린지 탭으로 가서 한 번 더 눌러야 했음)
              action={{ label: '챌린지 만들기', onPress: () => router.push('/challenges/new') }}
            />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const current = d.challenges.find((x) => x.id === (picked ?? d.lastChallengeId)) ?? d.challenges[0];
  const resting = d.isRest === true; // 옛 캐시(오프라인)엔 칸이 없을 수 있어서
  const shown = resting ? d.challenges.filter((x) => x.period !== 'week') : d.challenges;

  const record = async (
    body: { minutes?: number; qty?: number; startedAt?: string; endedAt?: string },
    ch: TodayChallenge | undefined = current,
  ) => {
    if (!ch || busyRef.current) return;
    const current = ch;
    busyRef.current = true;
    setBusy(true);
    setErr(null);
    try {
      const out = await createRecord({ challengeId: current.id, ...body });
      if (out.kind === 'queued') {
        setToast({
          text: `${current.name} 저장했어요 · 연결되면 올릴게요`,
          recordId: null,
          pendingId: out.clientEventId,
        });
        reload();
        return;
      }
      const res = out.result;
      const overlap = res.warnings.some((w) => w.code === 'OVERLAP');
      const late = res.warnings.some((w) => w.code === 'LATE_FOR_FINALIZED');
      const isCountNow = current.measure !== 'time' || current.isHabit;
      const label = isCountNow ? `${res.record.qty}회` : minutesKo(res.record.minutes); // 서버가 저장한 값으로(방금 끝 추정과 어긋나지 않게)
      // 지금이 틈 밖이면 '채움'엔 안 들어간다 — 기록은 됐는데 홈 숫자가 0인 이유를 바로(#163). 시간 기록만(횟수는 채움 자체가 없음)
      const timed = body.startedAt !== undefined; // 시각 넣어 기록 — 지금 틈 기준 안내는 안 맞아서 뺀다
      const outside = !timed && !isCountNow && !nowPiece.stale && !nowPiece.cur && (today.data?.todayGapMinutes ?? 0) > 0;
      // 일부만 틈 안이면 그 분만(#165 한 바퀴 — 15분 기록했는데 홈엔 '14분 채움'이라 헷갈렸음)
      const inside =
        !timed && !isCountNow && nowPiece.cur && today.data
          ? minutesInPiece(res.record.startedAt, res.record.endedAt, nowPiece.cur, today.data.date)
          : null;
      const partial = inside !== null && inside > 0 && inside < res.record.minutes;
      setToast({
        text: `${current.name} ${label} 기록했어요${outside ? ' · 틈 밖이라 채움엔 안 들어가요' : ''}${partial ? ` · 틈 안에는 ${minutesKo(inside)}만 들어가요` : ''}${overlap ? ' · 겹치는 기록이 있어요' : ''}${late ? ' · 이미 확정된 기간이라 점수에는 안 들어가요' : ''}`,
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

  const isCount = current && isCountCh(current);
  const quick = current
    ? isCount
      ? current.isHabit
        ? COUNT_OPTIONS.slice(0, 1)
        : COUNT_OPTIONS
      : timeOptions(quickValues)
    : [];
  const picks = homePicks(shown, nowPiece.cur?.bundle ?? null);
  const nameOf = new Map(d.challenges.map((x) => [x.id, x.name]));
  const todayRecs = (recs.data?.records ?? []).filter((r) => kstDate(r.endedAt) === d.date);
  const todayMin = todayRecs.reduce((s, r) => s + r.minutes, 0);
  const latest = [...todayRecs].sort((a, b) => b.endedAt.localeCompare(a.endedAt)); // 홈 카드는 최근 것부터 3줄
  // 기록 한 줄 — 홈 카드와 오늘 기록 시트가 같이 쓴다. 누르면 10번(고치기 · 지우기)
  const recordLine = (r: (typeof todayRecs)[number], first: boolean, fromSheet: boolean) => {
    const ch = d.challenges.find((x) => x.id === r.challengeId);
    const count = ch ? isCountCh(ch) : false;
    return (
      <Pressable
        key={r.id}
        onPress={() => {
          if (fromSheet) setTodayOpen(false);
          setEditing(r);
        }}
        accessibilityRole="button"
        accessibilityLabel={`${nameOf.get(r.challengeId) ?? ''} ${clockKo(r.endedAt)} 기록 고치기`}
        style={[styles.recordRow, { borderTopColor: first ? 'transparent' : c.line }]}
      >
        <Text kind="sub" color="inkSub" num style={styles.time}>
          {clockKo(r.endedAt)}
        </Text>
        <Text kind="row" numberOfLines={1} style={styles.grow}>
          {nameOf.get(r.challengeId) ?? '끝낸 챌린지'}
        </Text>
        <Text kind="sub" num>
          {count ? `${r.qty}회` : minutesKo(r.minutes)}
        </Text>
      </Pressable>
    );
  };
  const notice = d.reviewPrompt
    ? {
        text: d.reviewPrompt.kind === 'this' ? '이번 주 돌아보기' : '지난주 돌아보기',
        tail: d.reviewPrompt.kind === 'this' ? '›' : '오늘까지 ›',
        go: () => router.push({ pathname: '/review', params: { week: d.reviewPrompt!.week } }),
      }
    : adj && !adjShown
      ? { text: '이번 주 목표 맞춰볼까요?', tail: '›', go: () => setAdjOpen(true) }
      : null;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={styles.body}>
        <ScrollView contentContainerStyle={[styles.pad, { paddingHorizontal: look.gutter, gap: look.gap }]}>
          {/* 머리 = 날짜 굵게 / 닉네임 · 연속 N주 + 오른쪽 톱니 → 설정(#163, 아현 의견). 오프라인 · 올리기 전 기록은 검정 띠 한 줄(시안 v2) */}
          {d.offline || pending > 0 ? (
            <View style={[styles.offbar, { backgroundColor: c.ink }]} accessibilityLiveRegion="polite">
              <Text kind="xs" style={[styles.grow, { color: c.bg }]} numberOfLines={1}>
                {d.offline ? '오프라인 · 기록은 연결되면 보낼게요' : '올리기 전 기록이 있어요 · 연결되면 보낼게요'}
              </Text>
              {pending > 0 ? (
                <Text kind="xs" num style={[styles.offN, { color: c.bg }]}>
                  {`${pending}개 대기`}
                </Text>
              ) : null}
            </View>
          ) : null}
          <HomeHead date={d.date} nickname={me?.nickname ?? ''} streak={d.streakWeeks} />

          {/* 1 지금 틈 — 주인공 */}
          <View ref={nowRef} collapsable={false}>
            <TodayNow pieces={d.todayPieces ?? []} todayGapMinutes={d.todayGapMinutes ?? 0} now={nowPiece} />
          </View>

          {/* 2 지금 하기 좋은 것 — 4줄, 다 채운 건 빼고. 나머지는 챌린지 탭 */}
          <View style={styles.secHead}>
            <Text kind="strong" style={styles.grow} accessibilityRole="header">
              지금 하기 좋은 것
            </Text>
            <Pressable onPress={() => router.navigate('/challenges')} accessibilityRole="button" hitSlop={8}>
              <Text kind="sub" color="inkSub">
                {`전체 ${shown.length} ›`}
              </Text>
            </Pressable>
          </View>
          <View ref={pickRef} collapsable={false}>
            <HomeNowList
              picks={picks}
              quick={quickValues[0]}
              nowBundle={nowPiece.cur?.bundle ?? null}
              top={resting ? <RestBanner onChanged={today.reload} /> : null}
              busy={busy}
              onAdd={(ch) => void record(isCountCh(ch) ? { qty: 1 } : { minutes: quickValues[0] }, ch)}
              onOpen={setOpenCh}
            />
          </View>

          {/* 3 오늘 기록 — 최근 3줄을 바로(줄 누르면 10번), 넘치면 '전체 ›' 시트. 홈 아래가 비어 보이던 것(#165, 11-10 도연).
              없으면 아래 기록 줄을 가리키는 한 줄 */}
          <View style={[styles.todayCard, edge, { borderRadius: k.radiusCard }]}>
            <View style={styles.todayHead}>
              <Text kind="strong" style={styles.grow} accessibilityRole="header">
                오늘 기록
              </Text>
              {todayRecs.length > 3 ? (
                <Pressable onPress={() => setTodayOpen(true)} accessibilityRole="button" hitSlop={8}>
                  <Text kind="sub" color="inkSub" num>
                    {`${todayRecs.length}개 · ${minutesKo(todayMin)} · 전체 ›`}
                  </Text>
                </Pressable>
              ) : todayRecs.length ? (
                <Text kind="sub" color="inkSub" num>
                  {`${todayRecs.length}개 · ${minutesKo(todayMin)}`}
                </Text>
              ) : null}
            </View>
            {!recs.data ? null : latest.length ? (
              latest.slice(0, 3).map((r, i) => recordLine(r, i === 0, false))
            ) : (
              <Text kind="sub" color="inkSub" style={styles.todayEmpty}>
                {recs.error
                  ? '기록을 불러오지 못했어요'
                  : `아직 없어요 · 아래 +${quickValues[0]}분을 누르면 여기 쌓여요`}
              </Text>
            )}
          </View>

          {/* 4 알림 하나 — 돌아보기 먼저, 없으면 목표 맞추기. 할 일은 맨 아래(지금 틈 → 할 것 사이를 끊지 않게) */}
          {notice ? (
            <Pressable
              onPress={notice.go}
              accessibilityRole="button"
              style={[styles.notice, { backgroundColor: soft(c.teum) }]}
            >
              <Text kind="sub" color="teum" style={[styles.grow, styles.bold]}>
                {notice.text}
              </Text>
              <Text kind="xs" color="teum">
                {notice.tail}
              </Text>
            </Pressable>
          ) : null}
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

      {/* 기록 줄 — 탭 바로 위에 뜬 카드(#147). [챌린지 ▾] +15 +30 ⋯. 타이머가 켜져 있으면 그 줄이 맨 위 */}
      <View ref={dockRef} collapsable={false} style={[styles.dock, { backgroundColor: c.surface }]}>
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
                label={ch.groupName ? `${ch.name} · ${ch.groupName}` : isCountCh(ch) ? `${ch.name} · 횟수` : ch.name}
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
            style={[styles.pick, { backgroundColor: c.soft }]}
          >
            <Text kind="sub" numberOfLines={1} style={[styles.pickText, styles.bold]}>
              {current?.name ?? ''}
            </Text>
            {d.challenges.length > 1 ? (
              <Text kind="xs" color="inkSub" aria-hidden>
                {pickOpen ? '▴' : '▾'}
              </Text>
            ) : null}
          </Pressable>
          {current
            ? quick.slice(0, 2).map((o) => (
                <Pressable
                  key={o.label}
                  onPress={() => void (isCount ? record({ qty: o.value }) : record({ minutes: o.value }))}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`${current.name} ${o.a11y} 기록`}
                  style={[styles.add, { backgroundColor: c.accent, opacity: busy ? 0.5 : 1 }]}
                >
                  <Text kind="sub" color="onAccent" num style={styles.bold}>
                    {o.label}
                  </Text>
                </Pressable>
              ))
            : null}
          {current && (!isCount || quick.length > 2) ? (
            <Pressable
              onPress={() => setMoreOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={isCount ? '더 기록' : '타이머 · 시각 넣어 기록'}
              style={[styles.more, { backgroundColor: c.soft }]}
            >
              <Text kind="strong" aria-hidden>
                ⋯
              </Text>
            </Pressable>
          ) : null}
        </View>
        {err ? (
          <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
            {err}
          </Text>
        ) : null}
      </View>

      {/* ⋯ — 시간: 타이머 시작 · 시각 넣어 기록(길이 버튼은 바깥 +15 · +30 만) / 횟수: 남은 빠른 단위 */}
      <Sheet open={moreOpen && !!current} onClose={() => setMoreOpen(false)} title={current?.name ?? ''}>
        {(isCount ? quick.slice(2) : []).map((o) => (
          <SheetLine
            key={o.label}
            label={`${o.a11y} 기록`}
            onPress={() => {
              setMoreOpen(false);
              void (isCount ? record({ qty: o.value }) : record({ minutes: o.value }));
            }}
          />
        ))}
        {!d.timer && current && !isCount ? (
          <SheetLine
            label="타이머 시작"
            onPress={() => {
              setMoreOpen(false);
              void start();
            }}
          />
        ) : null}
        {current && !isCount ? (
          <SheetLine
            label="시각 넣어 기록"
            onPress={() => {
              setMoreOpen(false);
              setAtOpen(true);
            }}
          />
        ) : null}
      </Sheet>
      {atOpen && current ? (
        <RecordAtSheet
          challenge={current}
          today={d.date}
          weekStart={d.weekStart}
          busy={busy}
          onClose={() => setAtOpen(false)}
          onSave={(startedAt, endedAt) => {
            setAtOpen(false);
            void record({ startedAt, endedAt });
          }}
        />
      ) : null}

      {/* 오늘 기록 시트 — 줄 누르면 10번 */}
      <Sheet open={todayOpen} onClose={() => setTodayOpen(false)} title="오늘 기록">
        {todayRecs.length === 0 ? (
          <Text kind="sub" color="inkSub">
            {recs.error ? '기록을 불러오지 못했어요' : '아직 없어요'}
          </Text>
        ) : (
          latest.map((r, i) => recordLine(r, i === 0, true))
        )}
        {todayRecs.length ? (
          <Text kind="xs" color="inkSub">
            줄을 누르면 고치거나 지울 수 있어요
          </Text>
        ) : null}
      </Sheet>

      {/* 챌린지 줄 → 이번 주 기록 시트(10번으로) */}
      <Sheet open={openCh !== null} onClose={() => setOpenCh(null)} title={openCh?.name ?? ''}>
        {openCh ? (
          <RecordsList
            challengeId={openCh.id}
            listKey={listKey}
            isCount={isCountCh(openCh)}
            onPick={(r) => {
              setOpenCh(null);
              setEditing(r);
            }}
          />
        ) : null}
      </Sheet>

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
      {tourOn && me ? <HomeTour userId={me.id} onDone={() => setTourOn(false)} /> : null}
    </SafeAreaView>
  );
}

// ⋯ 시트 한 줄
function SheetLine({ label, onPress }: { label: string; onPress: () => void }) {
  const c = usePalette();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.recordRow, { borderTopColor: c.line }]}>
      <Text kind="row" num style={styles.grow}>
        {label}
      </Text>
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
    <View style={styles.listPad}>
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

// 홈 머리 = 날짜 굵게 / 닉네임 · 연속 N주 + 오른쪽 톱니 → 설정(#163). 빈 홈도 같이(#165)
function HomeHead({ date, nickname, streak }: { date: string; nickname: string; streak: number }) {
  const c = usePalette();
  const edge = useEdge();
  const gearRef = useTourTarget('gear');
  return (
    <View style={styles.head}>
      <View style={styles.grow}>
        <Text kind="strong" accessibilityRole="header">
          {dateText(date)}
        </Text>
        <Text kind="xs" color="inkSub" numberOfLines={1}>
          {nickname}
          {streak > 0 ? (
            <Text kind="xs" color="teum" style={styles.bold} num>
              {` · 연속 ${streak}주`}
            </Text>
          ) : null}
        </Text>
      </View>
      <View ref={gearRef} collapsable={false}>
        <Pressable
          onPress={() => router.push('/settings')}
          accessibilityRole="button"
          accessibilityLabel="설정"
          hitSlop={6}
          style={[styles.gear, edge, { backgroundColor: c.surface }]}
        >
          <GearIcon color={c.ink} />
        </Pressable>
      </View>
    </View>
  );
}

// 톱니(설정) — 아이콘 세트와 같은 선 굵기(viewBox 20). 색 네모 없이 글자색 선만(머리에 색 덩어리가 또 생기지 않게).
// 이빨 8개 바퀴 + 가운데 구멍(#165 — 전엔 선 8개라 해처럼 보였음, 11-10 도연)
const GEAR =
  'M8.61 3.96L8.89 2.08L11.11 2.08L11.39 3.96L13.29 4.74L14.81 3.61L16.39 5.19L15.26 6.71L16.04 8.61L17.92 8.89L17.92 11.11L16.04 11.39L15.26 13.29L16.39 14.81L14.81 16.39L13.29 15.26L11.39 16.04L11.11 17.92L8.89 17.92L8.61 16.04L6.71 15.26L5.19 16.39L3.61 14.81L4.74 13.29L3.96 11.39L2.08 11.11L2.08 8.89L3.96 8.61L4.74 6.71L3.61 5.19L5.19 3.61L6.71 4.74Z';
function GearIcon({ color }: { color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 20 20" fill="none" aria-hidden>
      <Path d={GEAR} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Circle cx={10} cy={10} r={2.4} stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.m, gap: space.m, paddingBottom: space.xl },
  body: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 40 },
  gear: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  offbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    borderRadius: radius.l,
    paddingVertical: space.s,
    paddingHorizontal: space.m,
  },
  offN: { fontSize: 11, fontWeight: '700' },
  secHead: { flexDirection: 'row', alignItems: 'baseline', marginTop: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, paddingHorizontal: space.xs },
  grow: { flex: 1 },
  bold: { fontWeight: '600' },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    borderRadius: radius.l * 1.33,
    paddingHorizontal: space.l,
    minHeight: 44,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    borderRadius: radius.l,
    paddingVertical: 9,
    paddingHorizontal: space.m,
    minHeight: 40,
  },
  listPad: { gap: 2 },
  recordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  time: { minWidth: 44 },
  todayCard: { paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.xs },
  todayHead: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingBottom: space.xs },
  todayEmpty: { paddingBottom: space.m },
  dock: {
    marginHorizontal: space.m,
    marginBottom: space.s,
    borderRadius: 14,
    padding: 6,
    gap: 6,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  dockRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pick: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.xs,
    minWidth: 0,
    height: 40,
    paddingHorizontal: space.m,
    borderRadius: radius.m + 2,
  },
  pickText: { flexShrink: 1 },
  add: {
    flex: 1,
    minWidth: 40,
    height: 40,
    borderRadius: radius.m + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  more: { width: 40, height: 40, borderRadius: radius.m + 2, alignItems: 'center', justifyContent: 'center' },
});
