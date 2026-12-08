// 시간표 탭(11-18 시안 — 도연 '에브리타임처럼 결국 이번 주 · 오늘 시간표가 메인'). 예전 6 이번 주 화면((stack)/week)이 탭으로.
// GET /v1/weeks/current(틈 조각 · 이번 주만 다른 일정) + GET /today(조각별 채운 분 · 오늘 · 서버 시각) + GET /timetables(그 주 시간표 블록).
// 한 화면, 스크롤 없이: 머리(제목 · '바꾸기' + 날짜 · 채움 / 틈 한 줄) → 주 그리드(일정 회색 · 틈 포인트색 테두리 · 채운 만큼 칠함)
// → 오늘 다음 틈 한 칸(기록 → 홈) → 작은 글자 링크 둘(이번 주 기록 · 지난주 돌아보기).
// (12-04 #207) GET /plans — 틈 칸에 계획(챌린지 이름). 틈 칸을 누르면 계획 넣기, 계획 칸을 누르면 고치기(components/plan-sheet.tsx).
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdjustSheet } from '@/components/adjust-sheet';
import { PlanSheet, type PlanTarget } from '@/components/plan-sheet';
import { RecordEditSheet } from '@/components/record-edit-sheet';
import { RestBanner, RestToggle } from '@/components/rest-week';
import { Button, Card, ListRow, Loading, Pressable, ScreenHeader, Sheet, Text } from '@/components/ui';
import { WeekExceptionsSheet } from '@/components/week-exceptions-sheet';
import { WeekRecords } from '@/components/week-records';
import { WeekTable } from '@/components/week-table';
import { WeekTimetableSheet } from '@/components/week-timetable-sheet';
import { WeekShiftsSheet } from '@/components/week-shifts-sheet';
import { FEATURES } from '@/lib/features';
import { useSession } from '@/lib/session';
import type { Adjustment } from '@/lib/adjust';
import { ApiError, getChallenges, getPlans, getTimetables, getWeek } from '@/lib/api';
import { freeSpan, todayPlan } from '@/lib/plans';
import { space } from '@/lib/theme';
import { getRecords, getToday, type RecordItem } from '@/lib/records';
import { addDaysIso } from '@/lib/review';
import { hhmm, kstNowMin } from '@/lib/today-gaps';
import { useApi } from '@/lib/use-api';
import { useLook, usePalette } from '@/lib/use-palette';
import { minutesKo } from '@/lib/time';
import { DAY_NAMES } from '@/lib/timetable-draft';
import { dayIndex, nextGap, tableBlocks, tableHours } from '@/lib/week-view';

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000);
const md = (d: Date) => `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
// '11월 16일 – 22일'
function weekText(weekStart: string): string {
  const s = addDays(weekStart, 0);
  const e = addDays(weekStart, 6);
  return s.getUTCMonth() === e.getUTCMonth() ? `${md(s)} – ${e.getUTCDate()}일` : `${md(s)} – ${md(e)}`;
}

export default function WeekScreen() {
  const c = usePalette();
  const look = useLook(); // 간격 설정이 화면 양옆 · 칸 사이도(#161)
  const { height } = useWindowDimensions();
  const week = useApi((signal) => getWeek('current', signal));
  const today = useApi((signal) => getToday(signal)); // 요일별 채운 틈 · 오늘 칸 · 서버 시각(#149)
  const tts = useApi((signal) => getTimetables(signal)); // 그 주 시간표의 일정 블록(회색 칸 이름)
  const chs = useApi((signal) => getChallenges('current', signal)); // 첫 주면 '지난주 돌아보기' 줄을 숨긴다
  const plans = useApi((signal) => getPlans('current', signal)); // 틈에 넣은 계획(#207)
  const [planTarget, setPlanTarget] = useState<PlanTarget | null>(null);
  const [openedAt] = useState(() => Date.now()); // 지금 시각(다음 틈 · 지금 선) — 열 때 기준
  const [timeline, setTimeline] = useState(false); // 기록 타임라인(16번, #36)
  const [exOpen, setExOpen] = useState(false); // 7 이번 주만 다른 일정(#30)
  const [adj, setAdj] = useState<Adjustment | null>(null); // 11 — 일정을 저장해 틈이 줄었으면 바로(#33)
  const [note, setNote] = useState<string | null>(null);
  const [changeOpen, setChangeOpen] = useState(false); // 이번 주 바꾸기 시트(#131)
  const [ttOpen, setTtOpen] = useState(false); // 이번 주 시간표 바꾸기(#32)
  const [shiftsOpen, setShiftsOpen] = useState(false); // 이번 주 근무표(#31)
  const { me } = useSession();
  const reloadAll = () => {
    week.reload();
    today.reload();
    plans.reload();
  };

  // 웹에서 로그아웃 상태로 /week 를 바로 열거나(401), 시간표가 없어졌으면(409) 분기 화면으로(리뷰 10-23)
  if (week.error instanceof ApiError && week.error.status === 401) return <Redirect href="/" />;
  if (week.error instanceof ApiError && week.error.code === 'NO_TIMETABLE') return <Redirect href="/timetable" />;
  if (!week.data) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Loading error={week.error} onRetry={week.reload} />
        </View>
      </SafeAreaView>
    );
  }
  const { gap, weekStart } = week.data;
  const t = today.data && today.data.weekStart === weekStart ? today.data : null;
  const todayIdx = t ? dayIndex(weekStart, t.date) : null;
  const nowMin = t ? kstNowMin(openedAt, t.offsetMs) : 0;
  const pieces = t?.weekPieces?.length
    ? t.weekPieces
    : gap.pieces.map((p) => ({ weekday: p.weekday, startMin: p.startMin, endMin: p.endMin, filledMinutes: 0 }));
  const filledSum = t?.weekFilledMinutes ? t.weekFilledMinutes.reduce((a, b) => a + b, 0) : 0;
  const dates = [0, 1, 2, 3, 4, 5, 6].map((d) => addDays(weekStart, d).getUTCDate());
  const tt = tts.data?.find((x) => x.id === week.data?.timetableId) ?? tts.data?.find((x) => x.isDefault);
  const blocks = tableBlocks(tt?.blocks ?? [], week.data.exceptions ?? [], weekStart);
  const next = t ? nextGap(pieces, todayIdx, nowMin) : null;
  // 계획은 이 화면이 보는 주(이번 주) 것만 — 다른 주 응답이 섞이지 않게
  const planList = plans.data && plans.data.weekStart === weekStart ? plans.data.plans : [];
  const planSum = planList.reduce((a, p) => a + p.endMin - p.startMin, 0);
  const myPlan = t && todayIdx !== null ? todayPlan(planList, todayIdx, nowMin) : null;
  const canPlan = !!t && !t.offline && !week.data.finalizedAt; // 챌린지 목록(/today)이 있어야 고를 수 있다
  // 한 시간 높이 — 머리 · 다음 틈 · 탭 바를 뺀 나머지에 그리드가 꼭 맞게(390×844 에서 약 27). 아주 낮은 폰은 14 아래로 안 줄이고 스크롤
  const { from, to } = tableHours([...blocks, ...pieces]);
  const hourH = Math.max(14, Math.min(34, Math.floor((height - 400) / Math.max(1, to - from))));

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={[styles.pad, { paddingHorizontal: Math.max(look.gutter, 20), gap: space.l }]}>
        {/* 머리 한 줄(다른 탭과 같은 ScreenHeader) — 제목 · 오른쪽 작은 '바꾸기', 아래 회색 한 줄 = 날짜 · 채움 / 틈.
            큰 숫자는 뺐다(11-18 도연 '위에 낑겨 놓은 것 같아') — 그리드가 그만큼 크다 */}
        <ScreenHeader
          title="시간표"
          right={
            <Button kind="secondary" tiny onPress={() => setChangeOpen(true)} accessibilityLabel="일정 바꾸기">
              {week.data.isRest ? '쉬는 중' : '바꾸기'}
            </Button>
          }
          sub={`${weekText(weekStart)} · ${minutesKo(filledSum)} 채움 / 틈 ${minutesKo(gap.gapMinutes)}${planSum ? ` · 계획 ${minutesKo(planSum)}` : ''}`}
        />
        {week.data.isRest ? <RestBanner onChanged={reloadAll} /> : null}
        {note ? (
          <Text kind="sub" color="accent" accessibilityLiveRegion="polite">
            {note}
          </Text>
        ) : null}

        <Card style={styles.tableCard}>
          <WeekTable
            blocks={blocks}
            pieces={pieces}
            dates={dates}
            todayIdx={todayIdx}
            nowMin={t ? nowMin : null}
            hourH={hourH}
            plans={planList}
            pieceOpen={(piece) => piece.weekday > (todayIdx ?? -1) || (piece.weekday === todayIdx && piece.endMin > nowMin)}
            onPiece={
              canPlan
                ? (piece) => {
                    // 지난 틈엔 안 넣는다. 오늘 지금 든 틈은 지금부터(10분 단위 올림)
                    const ti = todayIdx ?? -1;
                    if (piece.weekday < ti) return;
                    const from = piece.weekday === ti ? Math.max(piece.startMin, Math.ceil(nowMin / 10) * 10) : piece.startMin;
                    if (from >= piece.endMin) return;
                    const free = freeSpan({ weekday: piece.weekday, startMin: from, endMin: piece.endMin }, planList);
                    if (free) setPlanTarget({ kind: 'new', weekday: piece.weekday, ...free });
                  }
                : undefined
            }
            onPlan={
              canPlan
                ? (hit) => {
                    const plan = planList.find((x) => x.id === hit.id);
                    if (!plan) return;
                    // 늘릴 수 있는 끝 = 그 계획이 든 틈 조각 끝과 같은 요일 다음 계획 시작 중 이른 쪽
                    const pieceEnd =
                      pieces.find((x) => x.weekday === plan.weekday && x.startMin <= plan.startMin && plan.startMin < x.endMin)
                        ?.endMin ?? plan.endMin;
                    const nextStart = planList
                      .filter((x) => x.weekday === plan.weekday && x.startMin >= plan.endMin)
                      .reduce((m, x) => Math.min(m, x.startMin), 1440);
                    setPlanTarget({ kind: 'edit', plan, maxEnd: Math.max(plan.endMin, Math.min(pieceEnd, nextStart)) });
                  }
                : undefined
            }
          />
        </Card>

        {/* 오늘 다음 틈 한 칸 — 기록은 홈에서(지금 틈 · 챌린지 줄이 거기 있다) */}
        {myPlan ? (
          <Card style={styles.nextCard}>
            <View style={styles.grow}>
              <Text kind="xs" color="teum" num style={styles.bold}>
                {`${myPlan.now ? '지금 계획' : '오늘 계획'} · ${hhmm(myPlan.plan.startMin)} – ${hhmm(myPlan.plan.endMin)}`}
              </Text>
              <Text kind="title2" numberOfLines={1}>
                {myPlan.plan.challengeName}
              </Text>
            </View>
            <Button kind="secondary" tiny onPress={() => router.navigate('/today')}>
              기록
            </Button>
          </Card>
        ) : next ? (
          <Card style={styles.nextCard}>
            <View style={styles.grow}>
              <Text kind="xs" color="teum" style={styles.bold}>
                {next.now ? '지금 틈' : next.today ? '오늘 다음 틈' : `${DAY_NAMES[next.piece.weekday]}요일 다음 틈`}
              </Text>
              <Text kind="title2" num>
                {`${hhmm(next.piece.startMin)} – ${hhmm(next.piece.endMin)}`}
              </Text>
            </View>
            <Button kind="secondary" tiny onPress={() => router.navigate('/today')}>
              기록
            </Button>
          </Card>
        ) : null}

        {/* 작은 글자 링크 둘 — 이번 주 기록(펼침) · 지난주 돌아보기(첫 주는 숨김) */}
        <View style={styles.links}>
          <Pressable
            onPress={() => setTimeline((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: timeline }}
            hitSlop={8}
            style={styles.link}
          >
            <Text kind="sub" color="inkSub">
              {timeline ? '기록 닫기' : '이번 주 기록 ›'}
            </Text>
          </Pressable>
          {chs.data && !chs.data.firstWeek ? (
            <Pressable
              onPress={() => router.push({ pathname: '/review', params: { week: addDaysIso(weekStart, -7) } })}
              accessibilityRole="button"
              hitSlop={8}
              style={styles.link}
            >
              <Text kind="sub" color="inkSub">
                지난주 돌아보기 ›
              </Text>
            </Pressable>
          ) : null}
        </View>
        {timeline ? <Timeline /> : null}
      </ScrollView>
      <Sheet open={changeOpen} onClose={() => setChangeOpen(false)} title="일정 바꾸기">
        <View>
          <ListRow
            first
            title="이번 주만 다른 일정"
            right={week.data.exceptions?.length ? `${week.data.exceptions.length}개` : undefined}
            onPress={() => {
              setChangeOpen(false);
              setExOpen(true);
            }}
          />
          {FEATURES.shifts && (me?.types?.includes('shift') || week.data.shifts.length) ? (
            <ListRow
              title="이번 주 근무표"
              right={week.data.shifts.length ? week.data.shifts.map((x) => x.code).join(' ') : undefined}
              onPress={
                week.data.finalizedAt
                  ? undefined
                  : () => {
                      setChangeOpen(false);
                      setShiftsOpen(true);
                    }
              }
            />
          ) : null}
          {FEATURES.multiTimetable && !week.data.finalizedAt ? (
            <ListRow
              title="이번 주 시간표 바꾸기"
              right={week.data.timetableName}
              onPress={() => {
                setChangeOpen(false);
                setTtOpen(true);
              }}
            />
          ) : null}
          {!week.data.isRest ? (
            <RestToggle
              onChanged={() => {
                setChangeOpen(false);
                reloadAll();
              }}
            />
          ) : null}
          <ListRow
            title="시간표 고치기"
            onPress={() => {
              setChangeOpen(false);
              router.push('/timetable');
            }}
          />
        </View>
      </Sheet>
      {exOpen ? (
        <WeekExceptionsSheet
          weekStart={week.data.weekStart}
          todayIdx={todayIdx}
          initial={week.data.exceptions ?? []}
          onClose={() => setExOpen(false)}
          onSaved={() => {
            setExOpen(false);
            reloadAll();
            // 조정안은 기록 진행이 필요해 /today 가 만든다 — 저장 뒤 한 번 읽어 있으면 바로 띄움(실패해도 오늘 탭 카드로 남음)
            getToday()
              .then((t) => setAdj(t.offline ? null : (t.adjustment ?? null)))
              .catch(() => undefined);
          }}
        />
      ) : null}
      {shiftsOpen ? (
        <WeekShiftsSheet
          week={week.data}
          onClose={() => setShiftsOpen(false)}
          onSaved={() => {
            setShiftsOpen(false);
            setNote('이번 주 근무표 저장');
            reloadAll();
            // 틈이 줄었으면 조정 제안(11번) — 일정 저장 뒤와 같게
            getToday()
              .then((t) => setAdj(t.offline ? null : (t.adjustment ?? null)))
              .catch(() => undefined);
          }}
        />
      ) : null}
      {ttOpen ? (
        <WeekTimetableSheet
          currentId={week.data.timetableId}
          onClose={() => setTtOpen(false)}
          onSaved={() => {
            setTtOpen(false);
            setNote('이번 주 시간표 변경');
            reloadAll();
          }}
        />
      ) : null}
      {planTarget && t ? (
        <PlanSheet
          target={planTarget}
          challenges={t.challenges}
          todayIdx={todayIdx}
          onClose={() => setPlanTarget(null)}
          onSaved={(text) => {
            setPlanTarget(null);
            setNote(text);
            plans.reload();
          }}
        />
      ) : null}
      {adj ? (
        <AdjustSheet
          adjustment={adj}
          onClose={() => setAdj(null)}
          onDone={(text) => {
            setAdj(null);
            setNote(text);
            reloadAll();
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

// 16 이번 주 기록 — GET /records 를 날짜별 목록으로(components/week-records.tsx). 오늘 묶음은 고치기 시트용(챌린지 목록)
function Timeline() {
  const [key, setKey] = useState(0);
  const recs = useApi((signal) => getRecords('current', undefined, signal), [key]);
  const today = useApi((signal) => getToday(signal), [key]);
  const [editing, setEditing] = useState<RecordItem | null>(null);
  const [note, setNote] = useState<string | null>(null);
  if (!recs.data || !today.data)
    return <Loading error={recs.error ?? today.error} onRetry={() => setKey((k) => k + 1)} />;
  return (
    <Card>
      <WeekRecords records={recs.data.records} onPick={setEditing} />
      {note ? (
        <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
          {note}
        </Text>
      ) : null}
      {editing ? (
        <RecordEditSheet
          key={editing.id}
          record={editing}
          challenges={today.data.challenges}
          today={today.data.date}
          weekStart={today.data.weekStart}
          onClose={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null);
            setNote(text);
            setKey((k) => k + 1);
          }}
          onConflict={() => setKey((k) => k + 1)}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.l, paddingBottom: space.xl },
  grow: { flex: 1 },
  bold: { fontWeight: '700' },
  tableCard: { paddingHorizontal: 12, paddingTop: 14, paddingBottom: 16 }, // 숨 쉴 여백(11-18 도연 '되게 좁아 보여')
  nextCard: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: 14, paddingHorizontal: 18 },
  links: { flexDirection: 'row', justifyContent: 'center', gap: space.xl },
  link: { minHeight: 32, justifyContent: 'center' },
});
