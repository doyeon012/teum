// 6 이번 주 틈(11-12 탭에서 쌓인 화면으로 — 홈 [이번 주] 카드 · 알림 · 처음 설정 끝에서 열림) — GET /v1/weeks/current + GET /today(조각별 채운 분) (화면별데이터 6번). 틈이 엔진이라는 게 드러나는 첫 화면.
// 카드 하나: 머리(ui/Hero — 홈과 같은 링 72 + 큰 숫자) → 요일 동그라미(누르면 그날 결과: 채운 / 틈 + 조각 막대) → 기록 타임라인 버튼.
// 카드 아래 줄 목록: 일정 바꾸기(시트 — 이번 주만 다른 일정 · 근무표 · 쉬어가기 · 시간표 고치기, 소제목 · 설명 줄 없음 11-12 도연) · 지난주 돌아보기(첫 주는 숨김).
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdjustSheet } from '@/components/adjust-sheet';
import { RecordEditSheet } from '@/components/record-edit-sheet';
import { RestBanner, RestToggle } from '@/components/rest-week';
import { Button, Card, Hero, ListRow, Loading, Pressable, ScreenHeader, Sheet, Text } from '@/components/ui';
import { WeekExceptionsSheet } from '@/components/week-exceptions-sheet';
import { WeekRecords } from '@/components/week-records';
import { WeekTimetableSheet } from '@/components/week-timetable-sheet';
import { WeekShiftsSheet } from '@/components/week-shifts-sheet';
import { WeekGrid } from '@/components/week-ring';
import { FEATURES } from '@/lib/features';
import { useSession } from '@/lib/session';
import type { Adjustment } from '@/lib/adjust';
import { ApiError, getChallenges, getRankings, getWeek } from '@/lib/api';
import { vsLastWeek } from '@/lib/ranking';
import { space } from '@/lib/theme';
import { getRecords, getToday, type RecordItem } from '@/lib/records';
import { addDaysIso } from '@/lib/review';
import { kstNowMin } from '@/lib/today-gaps';
import { useApi } from '@/lib/use-api';
import { useLook, usePalette } from '@/lib/use-palette';
import { minutesKo } from '@/lib/time';
import { dayIndex, leftMinutes } from '@/lib/week-view';

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000);
const md = (d: Date) => `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;

// '10월 19일 – 25일'
function weekText(weekStart: string): string {
  const s = addDays(weekStart, 0);
  const e = addDays(weekStart, 6);
  return s.getUTCMonth() === e.getUTCMonth() ? `${md(s)} – ${e.getUTCDate()}일` : `${md(s)} – ${md(e)}`;
}

export default function WeekScreen() {
  const c = usePalette();
  const look = useLook(); // 간격 설정이 화면 양옆 · 칸 사이도(#161)
  const week = useApi((signal) => getWeek('current', signal));
  const today = useApi((signal) => getToday(signal)); // 요일별 채운 틈 · 오늘 칸 · 서버 시각(#149)
  const chs = useApi((signal) => getChallenges('current', signal)); // 첫 주면 '지난주 돌아보기' 줄을 숨긴다
  // 지난주 나(11-13 시안 1) — 같은 요일 · 시각까지 비교. 순위 API 의 me 만 쓴다(채운 시간 · 지난주 값이 같은 규칙)
  const rank = useApi((signal) => getRankings({ scope: 'friends', period: 'week' }, signal));
  const [openedAt] = useState(() => Date.now()); // 지금 시각(남은 틈 · 다음 틈 · 지난/지금 조각) — 열 때 기준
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
    rank.reload();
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
  const filled = t?.weekFilledMinutes ?? null;
  const nowMin = t ? kstNowMin(openedAt, t.offsetMs) : 0;
  const mapPieces = t?.weekPieces?.length
    ? t.weekPieces
    : gap.pieces.map((p) => ({ weekday: p.weekday, startMin: p.startMin, endMin: p.endMin, filledMinutes: 0 }));
  const filledSum = filled ? filled.reduce((a, b) => a + b, 0) : 0;
  const dates = [0, 1, 2, 3, 4, 5, 6].map((d) => addDays(weekStart, d).getUTCDate());
  const ratio = gap.gapMinutes ? Math.min(1, filledSum / gap.gapMinutes) : 0;
  const vs =
    rank.data && !rank.data.me.resting ? vsLastWeek(rank.data.me.filledMinutes, rank.data.me.lastWeekSoFar) : null;
  // 많이 한 것 3개(11-13 시안 3) — 이번 주 시간 챌린지 진행 순
  const top = (t?.challenges ?? [])
    .filter((x) => x.period === 'week' && x.measure === 'time' && x.progress > 0)
    .sort((a, b) => b.progress - a.progress)
    .slice(0, 3);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={[styles.pad, { paddingHorizontal: look.gutter, gap: look.gap }]}>
        {/* 탭에서 빠져 홈 [이번 주] 카드로 들어오는 화면(11-12 도연 '탭 3개로') — 뒤로 = 홈 */}
        <ScreenHeader title="이번 주" back={{ fallback: '/today', label: '홈으로' }} />
        {week.data.isRest ? (
          <Card>
            <RestBanner onChanged={reloadAll} />
          </Card>
        ) : null}
        {note ? (
          <Text kind="sub" color="accent" accessibilityLiveRegion="polite">
            {note}
          </Text>
        ) : null}

        {/* 카드 하나 — 머리는 홈 지금 틈과 같은 모양(링 72 + 큰 숫자, 11-12 도연 '원이 저렇게까지?' · '톤 통일') */}
        <Card style={styles.weekCard}>
          <Hero
            ratio={ratio}
            cap={weekText(weekStart)}
            big={minutesKo(filledSum)}
            tail=" 채움"
            sub={
              <View>
                <Text kind="sub" color="inkSub" num>
                  {`틈 ${minutesKo(gap.gapMinutes)} · 남은 틈 ${minutesKo(leftMinutes(gap.pieces, todayIdx, nowMin))}`}
                </Text>
                {vs ? (
                  <Text kind="sub" color="inkSub" num>
                    {vs.diffMinutes === 0 ? '지난주 이맘때와 같음' : '지난주 이맘때보다 '}
                    {vs.diffMinutes !== 0 ? (
                      <Text
                        kind="sub"
                        num
                        color={vs.diffMinutes > 0 ? 'teum' : 'inkSub'}
                        style={vs.diffMinutes > 0 ? styles.up : undefined}
                      >
                        {`${minutesKo(Math.abs(vs.diffMinutes))} ${vs.diffMinutes > 0 ? '더' : '덜'}`}
                      </Text>
                    ) : null}
                    {/* '채움'(틈 안)과 기준이 달라서 — 순위와 같은 기록 합(틈까지) 비교라 '기록'을 붙임 */}
                    {vs.diffMinutes !== 0 ? ' 기록' : ''}
                  </Text>
                ) : null}
              </View>
            }
          />
          <WeekGrid
            pieces={mapPieces}
            dates={dates}
            todayIdx={todayIdx}
            nowMin={t ? nowMin : null}
            dayFilled={filled}
          />
          {/* 카드 아래 작은 버튼 둘(11-12 도연 '일정 바꾸기 저 부분도 크기가 커 보여') — 이번 주 기록(16번 목록) · 일정 바꾸기(시트) */}
          <View style={styles.btns}>
            <Button kind="secondary" small onPress={() => setTimeline((v) => !v)} style={styles.btn}>
              {timeline ? '기록 닫기' : '이번 주 기록'}
            </Button>
            <Button kind="secondary" small onPress={() => setChangeOpen(true)} style={styles.btn}>
              {week.data.isRest ? '일정 바꾸기 · 쉬는 중' : '일정 바꾸기'}
            </Button>
          </View>
        </Card>
        {/* 많이 한 것 3개 — 누르면 챌린지 탭(11-13 시안 3) */}
        {top.length ? (
          <Card style={styles.topCard}>
            <Text kind="strong" accessibilityRole="header">
              많이 한 것
            </Text>
            {top.map((x, i) => (
              <Pressable
                key={x.id}
                onPress={() => router.navigate('/challenges')}
                accessibilityRole="button"
                accessibilityLabel={`${i + 1}위 ${x.name} ${minutesKo(x.progress)}`}
                style={[styles.topRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
              >
                <Text kind="sub" color="inkSub" num style={styles.topRank}>
                  {i + 1}
                </Text>
                <View style={styles.grow}>
                  <View style={styles.topLine}>
                    <Text kind="row" numberOfLines={1} style={styles.grow}>
                      {x.name}
                    </Text>
                    <Text kind="sub" color="inkSub" num>
                      {minutesKo(x.progress)}
                    </Text>
                  </View>
                  <View style={[styles.topBar, { backgroundColor: c.soft }]}>
                    <View
                      style={[
                        styles.topFill,
                        { width: `${(x.progress / top[0].progress) * 100}%`, backgroundColor: c.teum },
                      ]}
                    />
                  </View>
                </View>
              </Pressable>
            ))}
          </Card>
        ) : null}
        {/* 지난주 돌아보기 — 카드 아래 작은 글자 한 줄(첫 주는 숨김) */}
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
            setNote('이번 주 근무표를 넣었어요');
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
            setNote('이번 주 시간표를 바꿨어요');
            reloadAll();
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
  pad: { paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.xl, gap: space.m },
  grow: { flex: 1 },
  btns: { flexDirection: 'row', gap: space.s },
  btn: { flex: 1 },
  link: { alignSelf: 'center', minHeight: 32, justifyContent: 'center' },
  weekCard: { gap: space.l, paddingTop: 18, paddingBottom: 16, paddingHorizontal: 18 },
  up: { fontWeight: '700' },
  topCard: { gap: 2 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 48 },
  topRank: { width: 14, fontWeight: '700' },
  topLine: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  topBar: { height: 4, borderRadius: 2, overflow: 'hidden', marginTop: 5 },
  topFill: { height: '100%', borderRadius: 2 },
});
