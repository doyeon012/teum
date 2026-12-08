// 9 오늘(홈) — GET /today 한 장(화면별데이터 9번). 앱을 열면 바로 여기, 3초 안에 기록하고 닫는다.
// (#147 시안 v2) 날짜 → 지금 틈 카드 → 지금 하기 좋은 것 4줄 → 오늘 기록(최근 3줄 + 전체 시트, #165) → 알림 한 줄(맨 아래). 아래 기록 줄: [챌린지 ▾] +15 +30 ⋯(타이머 시작 · 시각 넣어 기록 — 길이 버튼은 바깥에만, #165 2차).
// 오늘 틈 + 남은 틈 + 연속 → 제안 한 줄 → 진행 3개(+접힘) → 챌린지 고르기 → +5/+15/+30/+60 · 방금 끝(횟수면 +1/+2/+3) → 토스트 되돌리기.
// 빈 상태(19번): 시간표 없음 → 3번, 챌린지 없음 → 챌린지 탭. 고치기(10번 시트)는 토스트 '고치기' 또는 진행 카드 → 이번 주 기록 목록 → 한 줄.
// 타이머: 기록 카드 맨 아래 줄(▶ 타이머 / 진행 중 · 끝), 6시간 넘게 켜져 있으면 24번 시트. 켜져 있어도 +N분은 막지 않는다(10-26).
// 목표 조정(11번, #33): /today 의 adjustment 가 있으면 그 제안마다 한 번 시트가 뜨고, 닫으면 '목표 맞춰볼까요?' 카드로 남는다.
// 계획(#207, 12-04): 오늘 계획이 있으면 '지금 틈' 카드 자리에 그 계획(챌린지 이름 · 기록 · 타이머) + 이번 주 계획 목록, 챌린지 목록은 '다른 챌린지 기록 ›' 시트로.
// 계획이 없으면 지금 틈 카드 + '계획 넣기' + 남은 목표 목록. 이번 주 목표가 없고 지난주 것이 있으면 맨 위에 '같은 목표로 이어하기'.
// 쉬어가는 주(#34): 진행 카드 맨 위에 '이번 주는 쉬어가요 · 다시 시작', 주 챌린지 진행은 숨김(달 챌린지는 줄인 목표로 그대로). 기록은 그대로.
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdjustSheet } from '@/components/adjust-sheet';
import { RecordAtSheet } from '@/components/record-at-sheet';
import { RecordEditSheet } from '@/components/record-edit-sheet';
import { minutesInPiece } from '@/lib/today-gaps';
import { RestBanner } from '@/components/rest-week';
import { TimerRow } from '@/components/timer-row';
import { HomeNowList, isCountCh, soft } from '@/components/home-now-list';
import { PlanHero, PlanList } from '@/components/home-plan';
import { PlanSheet, type PlanTarget } from '@/components/plan-sheet';
import { TodayNow, useNowPiece } from '@/components/today-now';
import { TimerStaleSheet } from '@/components/timer-stale-sheet';
import { HomeTour, tourSeen, useTourTarget } from '@/components/home-tour';
import { Button, Card, Empty, ListRow, Loading, Pressable, ScreenHeader, Sheet, Text, Toast } from '@/components/ui';
import { ApiError, continueWeek, getChallenges, getPlans, getRankings } from '@/lib/api';
import { freeSpan, progressText, todayPlan } from '@/lib/plans';
import { LeagueTile, StreakTile, WeekTile } from '@/components/home-tiles';
import { dayIndex } from '@/lib/week-view';
import { successFeel, tapFeel } from '@/lib/haptics';
import { riseIn } from '@/lib/motion';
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
import { clockKo, minutesKo } from '@/lib/time';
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
  const { me } = useSession(); // 홈 둘러보기(처음 한 번)
  const today = useApi((signal) => getToday(signal));
  // 첫 홈 둘러보기(#165) — 챌린지가 있는 홈에 처음 왔을 때 한 번. 설정에서 '다시 보기'를 누르고 오면 다시(포커스마다 확인)
  const nowRef = useTourTarget('now');
  const pickRef = useTourTarget('pick');
  const weekTileRef = useTourTarget('week'); // 둘러보기 '이번 주' — 탭에서 빠져 홈 카드로(11-12)
  // 홈 칸이 처음 그려질 때 위에서부터 차례로(11-13 '심심해') — 탭은 계속 떠 있어서 앱을 열 때 한 번
  const reduced = useReducedMotion();
  const rise = (i: number) => (reduced ? undefined : riseIn(i));
  const [tourOn, setTourOn] = useState(false);
  const tourReady = !!me && !!today.data && !today.data.empty && today.data.challenges.length > 0;
  useFocusEffect(
    useCallback(() => {
      if (tourReady && me && !tourSeen(me.id)) setTourOn(true);
    }, [tourReady, me]),
  );
  const [busy, setBusy] = useState(false);
  const [cheer, setCheer] = useState(0); // 목표를 채운 순간 +1 → 지금 틈 링이 한 번 튐(11-12 손맛)
  const [doneName, setDoneName] = useState<string | null>(null); // 방금 목표를 채운 챌린지 — 지금 틈 윗줄에 3초(11-16)
  useEffect(() => {
    if (!doneName) return;
    const id = setTimeout(() => setDoneName(null), 3000);
    return () => clearTimeout(id);
  }, [doneName, cheer]);
  const [passed, setPassed] = useState<string | null>(null); // 방금 앞지른 친구 — 리그 칸이 잠깐 강조(11-12 손맛)
  const myRank = useRef<number | null>(null);
  const busyRef = useRef(false); // 두 번 탭이 같은 렌더 안에 들어와도 한 번만(리뷰 10-26)
  const [toast, setToast] = useState<{ text: string; recordId: string | null; pendingId?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [openCh, setOpenCh] = useState<TodayChallenge | null>(null); // 줄을 눌러 연 챌린지 — 기록 시트(+30 · 타이머 · 시각 · 이번 주 기록)
  const [todayOpen, setTodayOpen] = useState(false); // 오늘 기록 시트
  const [atCh, setAtCh] = useState<TodayChallenge | null>(null); // 기록 시트 → 시각 넣어 기록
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
  const plans = useApi((signal) => getPlans('current', signal), [today.data?.fetchedAt]); // 틈에 넣은 계획(#207)
  const chw = useApi((signal) => getChallenges('current', signal), [today.data?.fetchedAt]); // 이어하기 대기(지난주 목표)
  const [planTarget, setPlanTarget] = useState<PlanTarget | null>(null);
  const [othersOpen, setOthersOpen] = useState(false); // 계획 있는 날 '다른 챌린지 기록'
  const league = useApi((signal) => getRankings({ scope: 'friends', period: 'week' }, signal), [today.data?.fetchedAt]); // 홈 친구 리그 한 줄(11-12)
  // 친구를 앞지르면(순위가 올라가면) 앞지른 사람 이름을 5초 동안 리그 칸에(11-12 손맛). 첫 로드는 비교만 저장
  useEffect(() => {
    const r = league.data;
    if (!r || r.total < 2 || r.me.resting) return;
    const now = r.me.rank;
    const before = myRank.current;
    myRank.current = now;
    if (before === null || now === null || now >= before) return;
    const below = r.items.find((x) => !x.isMe && x.rank === now + 1);
    setPassed(below?.nickname ?? '');
    successFeel();
    // 아래 알림 줄 맨 앞에도(11-13 시안 6) — 방금 기록 알림이 떠 있으면 되돌리기는 그대로 두고 앞에 붙임
    const head = `${below ? `${below.nickname} 앞지름 · ` : ''}친구 중 ${now}위`;
    setToast((t) => (t ? { ...t, text: `${head} · ${t.text}` } : { text: head, recordId: null }));
  }, [league.data]);
  useEffect(() => {
    if (passed === null) return;
    const t = setTimeout(() => setPassed(null), 5000);
    return () => clearTimeout(t);
  }, [passed]);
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
          <ScreenHeader title="오늘" />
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
          <HomeHead date={d.date} />
          {d.empty === 'no_timetable' ? (
            <Empty
              title="시간표 없음"

              action={{ label: '시간표 넣기', onPress: () => router.push('/timetable') }}
            />
          ) : (
            <Empty
              title="챌린지 없음"
              body={d.todayGapMinutes !== null ? `오늘 틈 ${minutesKo(d.todayGapMinutes)}` : undefined}
              // 바로 만들기 화면으로(#165 — 전엔 챌린지 탭으로 가서 한 번 더 눌러야 했음)
              action={{ label: '챌린지 만들기', onPress: () => router.push('/challenges/new') }}
            />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const resting = d.isRest === true; // 옛 캐시(오프라인)엔 칸이 없을 수 있어서
  const shown = resting ? d.challenges.filter((x) => x.period !== 'week') : d.challenges;

  const record = async (
    body: { minutes?: number; qty?: number; startedAt?: string; endedAt?: string },
    ch: TodayChallenge | null | undefined,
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
          text: `${current.name} 기록 · 연결되면 올림`,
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
      const outside =
        !timed && !isCountNow && !nowPiece.stale && !nowPiece.cur && (today.data?.todayGapMinutes ?? 0) > 0;
      // 일부만 틈 안이면 그 분만(#165 한 바퀴 — 15분 기록했는데 홈엔 '14분 채움'이라 헷갈렸음)
      const inside =
        !timed && !isCountNow && nowPiece.cur && today.data
          ? minutesInPiece(res.record.startedAt, res.record.endedAt, nowPiece.cur, today.data.date)
          : null;
      const partial = inside !== null && inside > 0 && inside < res.record.minutes;
      // 손맛(11-12): 기록마다 가벼운 진동, 이번 주 목표를 이 기록으로 넘으면 성공 진동 + 링 튐 + 토스트 앞머리
      const amount = isCountNow ? res.record.qty : res.record.minutes;
      const reached =
        !!current.target && current.progress < current.target && current.progress + amount >= current.target;
      if (reached) {
        successFeel();
        setCheer((n) => n + 1);
        setDoneName(current.name);
      } else tapFeel();
      setToast({
        text: `${current.name} ${label} 기록${reached ? ' · 목표 완료' : ''}${outside ? ' · 틈 밖' : ''}${partial ? ` · 틈 안 ${minutesKo(inside)}` : ''}${overlap ? ' · 겹침' : ''}${late ? ' · 점수 제외' : ''}`,
        recordId: res.record.id,
      });
      reload();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '기록 실패');
    } finally {
      busyRef.current = false;
      setBusy(false);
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
      setErr(e instanceof ApiError ? e.message : '되돌리기 실패');
    }
  };

  // 타이머 시작: 서버 시각으로. 다른 기기에서 켠 게 있으면 409 → 다시 불러와 그 '진행 중'을 보여 준다.
  const start = async (current: TodayChallenge) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr(null);
    try {
      await startTimer(current.id);
    } catch (e) {
      setErr(
        e instanceof ApiError && e.code === 'TIMER_RUNNING'
          ? '이미 켜진 타이머 있음'
          : e instanceof ApiError
            ? e.message
            : '연결되면 켤 수 있음', // 타이머 시작만은 온라인에서(코드설계 2-2)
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
        setToast({ text: '1분 미만은 기록 안 됨', recordId: null });
        return;
      }
      const out = await stopTimer(t.id);
      if (out.kind === 'queued') {
        setToast({ text: `${t.challengeName} 기록 · 연결되면 올림`, recordId: null });
        reload();
        return;
      }
      const res = out.result;
      if (res.duplicate) setToast({ text: '다른 기기에서 이미 끔', recordId: null });
      else {
        const overlap = res.warnings.some((w) => w.code === 'OVERLAP');
        const late = res.warnings.some((w) => w.code === 'LATE_FOR_FINALIZED');
        setToast({
          text: `${t.challengeName} ${minutesKo(res.record.minutes)} 기록${overlap ? ' · 겹침' : ''}${late ? ' · 점수 제외' : ''}`,
          recordId: res.record.id,
        });
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === 'TIMER_TOO_LONG') setStaleManual({ id: t.id, elapsed });
      else
        setErr(
          e instanceof ApiError && e.code === 'NOT_FOUND'
            ? '다른 기기에서 지운 타이머'
            : e instanceof ApiError
              ? e.message
              : '타이머 끄기 실패',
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

  // 기록 시트의 빠른 단위 — 시간은 설정 › 빠른 기록 값, 횟수는 1 · 2 · 3회(습관은 1회만)
  const quickFor = (ch: TodayChallenge) =>
    isCountCh(ch) ? (ch.isHabit ? COUNT_OPTIONS.slice(0, 1) : COUNT_OPTIONS) : timeOptions(quickValues);
  const picks = homePicks(shown, nowPiece.cur?.bundle ?? null);
  // 계획(#207) — 이 화면이 보는 주 것만. 오늘 아직 안 했고 안 끝난 계획이 있으면 그게 홈 주인공
  const todayIdx = dayIndex(d.weekStart, d.date);
  const planList = plans.data && plans.data.weekStart === d.weekStart ? plans.data.plans : [];
  const mine = nowPiece.stale ? null : todayPlan(planList, todayIdx, nowPiece.nowMin);
  const mineCh = mine ? d.challenges.find((x) => x.id === mine.plan.challengeId) : undefined;
  // '계획 넣기' 자리 = 지금 틈(지금부터, 10분 단위 올림) 또는 오늘 다음 틈. 없으면 시간표 탭으로
  const planSpot = () => {
    const piece = nowPiece.stale ? undefined : (nowPiece.cur ?? nowPiece.next);
    if (!piece) return null;
    const from = Math.max(piece.startMin, Math.ceil(nowPiece.nowMin / 10) * 10);
    if (from >= piece.endMin) return null;
    return freeSpan({ weekday: todayIdx, startMin: from, endMin: piece.endMin }, planList);
  };
  const addPlan = () => {
    const spot = planSpot();
    if (spot) setPlanTarget({ kind: 'new', weekday: todayIdx, ...spot });
    else router.navigate('/week');
  };
  const pendingGoals = !d.offline && chw.data && chw.data.weekStart === d.weekStart ? chw.data.pending : [];
  const doContinue = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr(null);
    try {
      await continueWeek('current');
      setToast({ text: '이번 주 목표 정함', recordId: null });
      reload();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '이어하기 실패');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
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
      ? { text: '이번 주 목표 조정', tail: '›', go: () => setAdjOpen(true) }
      : null;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={styles.body}>
        <ScrollView contentContainerStyle={[styles.pad, { paddingHorizontal: look.gutter, gap: look.gap }]}>
          {/* 머리 = 날짜 굵게 / 닉네임 · 연속 N주 + 오른쪽 톱니 → 설정(#163, 아현 의견). 오프라인 · 올리기 전 기록은 검정 띠 한 줄(시안 v2) */}
          {d.offline || pending > 0 ? (
            <View style={[styles.offbar, { backgroundColor: c.ink }]} accessibilityLiveRegion="polite">
              <Text kind="xs" style={[styles.grow, { color: c.bg }]} numberOfLines={1}>
                {d.offline ? '오프라인' : '올리기 전'}
              </Text>
              {pending > 0 ? (
                <Text kind="xs" num style={[styles.offN, { color: c.bg }]}>
                  {`${pending}개 대기`}
                </Text>
              ) : null}
            </View>
          ) : null}
          <HomeHead date={d.date} />

          {/* 알림 하나 — 돌아보기 먼저, 없으면 목표 맞추기. 날짜 바로 아래(11-16 도연 '맨 아래 말고 따로' — 기한이 있는 일이라 먼저 보이게) */}
          {notice ? (
            <Pressable
              onPress={notice.go}
              hitSlop={{ top: 2, bottom: 2 }}
              accessibilityRole="button"
              style={[styles.notice, { backgroundColor: soft(c.teum) }]}
            >
              <Text kind="sub" style={[styles.grow, styles.bold]}>
                {notice.text}
              </Text>
              <Text kind="xs">
                {notice.tail}
              </Text>
            </Pressable>
          ) : null}

          {/* 1 지금 틈 — 주인공 */}
          {/* 이번 주 목표가 없고 지난주 것이 있으면 — 빈 숫자 대신 다음 할 일 하나(#207 시안 5) */}
          {pendingGoals.length ? (
            <Card>
              <Text kind="row">이번 주 목표 없음</Text>
              <Text kind="sub" color="inkSub" num numberOfLines={2}>
                {`지난주 · ${pendingGoals
                  .map((p) => {
                    const m = d.challenges.find((x) => x.id === p.id)?.measure;
                    return `${p.name} ${m === 'time' ? minutesKo(p.lastTarget) : `${p.lastTarget}회`}`;
                  })
                  .join(' · ')}`}
              </Text>
              <Button onPress={() => void doContinue()} busy={busy}>
                같은 목표로 이어하기
              </Button>
            </Card>
          ) : null}

          <Animated.View ref={nowRef} collapsable={false} style={rise(0)}>
            {mine ? (
              <PlanHero
                plan={mine.plan}
                now={mine.now}
                nowMin={nowPiece.nowMin}
                challenge={mineCh}
                timerOn={!!d.timer}
                busy={busy}
                onRecord={() => (mineCh ? setOpenCh(mineCh) : undefined)}
                onTimer={() => (mineCh ? void start(mineCh) : undefined)}
              />
            ) : (
              <TodayNow
                pieces={d.todayPieces ?? []}
                todayGapMinutes={d.todayGapMinutes ?? 0}
                now={nowPiece}
                pulseKey={cheer}
                doneName={doneName}
              />
            )}
          </Animated.View>
          {/* 계획 없는 날 — 지금 · 다음 틈에 계획 넣기(오늘 틈이 없으면 시간표 탭). 챌린지가 있어야 고를 게 있다 */}
          {!mine && !d.offline && shown.length > 0 ? (
            <Button kind="secondary" onPress={addPlan} disabled={busy}>
              계획 넣기
            </Button>
          ) : null}

          {/* 켜진 타이머 — 아래 기록 바가 없어져서(11-12) 지금 틈 카드 바로 밑에 한 줄 */}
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
          {err ? (
            <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
              {err}
            </Text>
          ) : null}

          {/* 2 작은 카드 두 칸(11-12 도연 시안 A — 애플 피트니스 '요약') — [이번 주] [친구 리그 또는 연속]. 누르면 그 탭 */}
          {d.weekFilledMinutes && d.weekGapMinutes !== null ? (
            <Animated.View ref={weekTileRef} collapsable={false} style={[styles.tiles, rise(1)]}>
              <WeekTile
                filled={d.weekFilledMinutes}
                gapMinutes={d.weekGapMinutes}
                todayIdx={dayIndex(d.weekStart, d.date)}
                onPress={() => router.navigate('/week')}
              />
              {league.data && league.data.total >= 2 && !league.data.me.resting ? (
                <LeagueTile data={league.data} passed={passed} onPress={() => router.navigate('/groups')} />
              ) : (
                <StreakTile weeks={d.streakWeeks} />
              )}
            </Animated.View>
          ) : null}

          {/* 3 이번 주 챌린지 — 제목은 카드 안 머리(시안 A). 진행 중 4줄, 지금 틈에 맞는 것 먼저 · 다 채운 건 빼고. 줄 오른쪽 +15분 = 바로 기록, 줄 누르면 기록 시트 */}
          <Animated.View ref={pickRef} collapsable={false} style={[styles.planCol, { gap: look.gap }, rise(2)]}>
            <PlanList
              plans={planList}
              todayIdx={todayIdx}
              onOpen={(p) => {
                const ch = d.challenges.find((x) => x.id === p.challengeId);
                if (ch) setOpenCh(ch);
              }}
            />
            {mine ? (
              <View style={styles.others}>
                <Pressable onPress={() => setOthersOpen(true)} accessibilityRole="button" hitSlop={13}>
                  <Text kind="sub" color="inkSub">
                    다른 챌린지 기록 ›
                  </Text>
                </Pressable>
              </View>
            ) : (
            <HomeNowList
              picks={picks}
              quick={quickValues[0]}
              nowBundle={nowPiece.cur?.bundle ?? null}
              head={
                <View style={styles.cardHead}>
                  <Text kind="strong" style={styles.grow} accessibilityRole="header">
                    남은 목표
                  </Text>
                  <Pressable onPress={() => router.navigate('/challenges')} accessibilityRole="button" hitSlop={13}>
                    <Text kind="sub" color="inkSub">
                      {`전체 ${shown.length} ›`}
                    </Text>
                  </Pressable>
                </View>
              }
              top={resting ? <RestBanner onChanged={today.reload} /> : null}
              busy={busy}
              onAdd={(ch) => void record(isCountCh(ch) ? { qty: 1 } : { minutes: quickValues[0] }, ch)}
              onOpen={setOpenCh}
            />
            )}
          </Animated.View>

          {/* 3 오늘 기록 — 최근 3줄(줄 누르면 10번), 넘치면 '전체 ›' 시트. 제목은 '지금 하기 좋은 것'처럼 카드 밖.
              기록이 없으면 칸째 숨김(11-12 도연 '없어서 없어 보여') */}
          {latest.length ? (
            <>
              <View style={styles.secHead}>
                <Text kind="strong" style={styles.grow} accessibilityRole="header">
                  오늘 기록
                </Text>
                {todayRecs.length > 3 ? (
                  <Pressable onPress={() => setTodayOpen(true)} accessibilityRole="button" hitSlop={13}>
                    <Text kind="sub" color="inkSub" num>
                      {`${minutesKo(todayMin)} · 전체 ${todayRecs.length} ›`}
                    </Text>
                  </Pressable>
                ) : (
                  <Text kind="sub" color="inkSub" num>
                    {minutesKo(todayMin)}
                  </Text>
                )}
              </View>
              <View style={[styles.todayCard, edge, { borderRadius: k.radiusCard }]}>
                {latest.slice(0, 3).map((r, i) => recordLine(r, i === 0, false))}
              </View>
            </>
          ) : null}

        </ScrollView>
        <Toast
          message={toast?.text ?? null}
          nonce={toast?.recordId ?? toast?.pendingId ?? null}
          action={toast?.recordId || toast?.pendingId ? '되돌리기' : undefined}
          onAction={() => void undo()}
          onDismiss={() => setToast(null)}
        />
      </View>

      {atCh ? (
        <RecordAtSheet
          challenge={atCh}
          today={d.date}
          weekStart={d.weekStart}
          busy={busy}
          onClose={() => setAtCh(null)}
          onSave={(startedAt, endedAt) => {
            const ch = atCh;
            setAtCh(null);
            void record({ startedAt, endedAt }, ch);
          }}
        />
      ) : null}

      {planTarget ? (
        <PlanSheet
          target={planTarget}
          challenges={shown}
          todayIdx={todayIdx}
          onClose={() => setPlanTarget(null)}
          onSaved={(text) => {
            setPlanTarget(null);
            setToast({ text, recordId: null });
            plans.reload();
          }}
        />
      ) : null}

      {/* 계획 있는 날 — 계획 밖 챌린지를 기록하는 길(챌린지 목록은 홈에서 빠져서) */}
      <Sheet open={othersOpen} onClose={() => setOthersOpen(false)} title="기록">
        <View>
          {shown.map((ch, i) => (
            <ListRow
              key={ch.id}
              first={i === 0}
              title={ch.name}
              right={progressText({ target: ch.target, progress: ch.progress, count: isCountCh(ch) })}
              onPress={() => {
                setOthersOpen(false);
                setOpenCh(ch);
              }}
            />
          ))}
        </View>
      </Sheet>

      {/* 오늘 기록 시트 — 줄 누르면 10번 */}
      <Sheet open={todayOpen} onClose={() => setTodayOpen(false)} title="오늘 기록">
        {todayRecs.length === 0 ? (
          <Text kind="sub" color="inkSub">
            {recs.error ? '불러오기 실패' : '없음'}
          </Text>
        ) : (
          latest.map((r, i) => recordLine(r, i === 0, true))
        )}
      </Sheet>

      {/* 챌린지 줄 → 기록 시트(11-12 도연 '아래 바가 항상 있어서 — 필요할 때만'): 빠른 단위 · 타이머 · 시각 넣어 기록 → 이번 주 기록(누르면 10번) */}
      <Sheet open={openCh !== null} onClose={() => setOpenCh(null)} title={openCh?.name ?? ''}>
        {openCh ? (
          <View style={styles.quickRow}>
            {quickFor(openCh).map((o) => (
              <Pressable
                key={o.label}
                onPress={() => {
                  const ch = openCh;
                  setOpenCh(null);
                  void record(isCountCh(ch) ? { qty: o.value } : { minutes: o.value }, ch);
                }}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`${openCh.name} ${o.a11y} 기록`}
                style={[styles.add, { backgroundColor: c.accent, opacity: busy ? 0.5 : 1 }]}
              >
                <Text kind="sub" color="onAccent" num style={styles.bold}>
                  {o.label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {/* 타이머 · 시각 넣기 = 작은 버튼 둘 나란히(줄 목록으로 쭉 늘어놓지 않게, 11-12 도연) */}
        {openCh && !isCountCh(openCh) ? (
          <View style={styles.acts}>
            {!d.timer ? (
              <Button
                kind="secondary"
                small
                style={styles.act}
                onPress={() => {
                  const ch = openCh;
                  setOpenCh(null);
                  void start(ch);
                }}
              >
                타이머 시작
              </Button>
            ) : null}
            <Button
              kind="secondary"
              small
              style={styles.act}
              onPress={() => {
                setAtCh(openCh);
                setOpenCh(null);
              }}
            >
              시각 넣어 기록
            </Button>
          </View>
        ) : null}
        {openCh ? (
          <Text kind="strong" style={styles.sheetSec} accessibilityRole="header">
            이번 주 기록
          </Text>
        ) : null}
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
// 이번 주 그 챌린지 기록 목록 — '수 07:42–08:12 | 30분 ›', 횟수는 '수 08:12 | 2회 ›'. 한 줄 누르면 10번 시트.
const KDAY = ['일', '월', '화', '수', '목', '금', '토'];
const kstHm = (iso: string) => new Date(Date.parse(iso) + 9 * 3_600_000).toISOString().slice(11, 16);
const dayHm = (iso: string) => `${KDAY[new Date(Date.parse(iso) + 9 * 3_600_000).getUTCDay()]} ${kstHm(iso)}`;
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
        {list.error ? '불러오기 실패' : '불러오는 중…'}
      </Text>
    );
  }
  if (list.data.records.length === 0) {
    return (
      <Text kind="xs" color="inkSub" style={styles.listPad}>
        이번 주 기록 없음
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
          accessibilityLabel={`${dayHm(r.endedAt)} ${isCount ? `${r.qty}회` : minutesKo(r.minutes)} 기록 고치기`}
          style={[styles.recordRow, { borderTopColor: c.line }]}
        >
          {/* 주 기록 목록(week-records)과 같은 줄: 요일 · 24시 시각 | 양 › */}
          <Text kind="sub" color="inkSub" num style={styles.grow}>
            {isCount ? dayHm(r.endedAt) : `${dayHm(r.startedAt)}–${kstHm(r.endedAt)}`}
            {r.overlapIds.length ? ' · 겹침' : ''}
          </Text>
          <Text kind="row" num>
            {isCount ? `${r.qty}회` : minutesKo(r.minutes)}
          </Text>
          <Text kind="sub" color="inkSub" aria-hidden>
            ›
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

// 홈 머리 = 날짜(다른 탭 제목과 같은 크기) + 오른쪽 톱니 → 설정(#163). 닉네임 · 연속 N주 줄은 뺌(11-12 도연 '필요없어 보여')
function HomeHead({ date }: { date: string }) {
  const c = usePalette();
  const edge = useEdge();
  const gearRef = useTourTarget('gear');
  return (
    <View style={styles.head}>
      <View style={styles.grow}>
        <Text kind="title2" accessibilityRole="header">
          {dateText(date)}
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
  planCol: { gap: space.m },
  others: { alignItems: 'center', minHeight: 32, justifyContent: 'center' },
  pad: { paddingHorizontal: space.l, paddingTop: space.m, gap: space.m, paddingBottom: space.xl },
  body: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 40 }, // 탭 제목 줄 높이 40 — 네 탭 같게
  gear: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  offbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    borderRadius: radius.l,
    paddingVertical: space.s,
    paddingHorizontal: space.m,
  },
  offN: { fontSize: 12, fontWeight: '700' },
  secHead: { flexDirection: 'row', alignItems: 'baseline', marginTop: space.xs },
  tiles: { flexDirection: 'row', gap: space.m },
  cardHead: { flexDirection: 'row', alignItems: 'baseline', paddingTop: space.m, paddingBottom: space.xs },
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
  todayCard: { paddingHorizontal: space.l, paddingVertical: space.xs },
  quickRow: { flexDirection: 'row', gap: space.s },
  sheetSec: { marginTop: space.s },
  // 빠른 단위 = 홈 줄의 +15분 알약과 같은 모양(작게, 늘이지 않음 — 11-12 도연 '크기가 밤티')
  add: {
    minWidth: 64,
    height: 34,
    paddingHorizontal: space.m,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acts: { flexDirection: 'row', gap: space.s },
  act: { flex: 1 },
});
