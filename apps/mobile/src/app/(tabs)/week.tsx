// 6 이번 주 틈 — GET /v1/weeks/current (화면별데이터 6번, grill 10-23). 틈이 엔진이라는 게 드러나는 첫 화면.
// (#139) 이번 주 탭 = 틈만: 요약 한 카드(틈 · 챌린지로 정한 바 · 요일 7칸) → 챌린지 탭으로 가는 줄 하나.
// 요약 카드 맨 아래 한 줄: 묶음 · '기록 타임라인'(16번). '이번 주 바꾸기'는 제목 옆 버튼 → 시트(7번 예외 · 근무표 · 이번 주 시간표 · 다음 주부터 시간표 · 쉬어가기).
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdjustSheet } from '@/components/adjust-sheet';
import { RecordEditSheet } from '@/components/record-edit-sheet';
import { RestBanner, RestToggle } from '@/components/rest-week';
import { Card, ListRow, Loading, Pressable, ProgressBar, Sheet, Text } from '@/components/ui';
import { WeekExceptionsSheet } from '@/components/week-exceptions-sheet';
import { WeekTimeline } from '@/components/week-timeline';
import { WeekTimetableSheet } from '@/components/week-timetable-sheet';
import { WeekShiftsSheet } from '@/components/week-shifts-sheet';
import { FEATURES } from '@/lib/features';
import { useSession } from '@/lib/session';
import type { Adjustment } from '@/lib/adjust';
import { ApiError, type GapPiece, getChallenges, getWeek } from '@/lib/api';
import { radius, space } from '@/lib/theme';
import { minutesKo } from '@/lib/time';
import { clock, DAY_NAMES, gapText } from '@/lib/timetable-draft';
import { getRecords, getToday, type RecordItem } from '@/lib/records';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

const BUNDLE_NAMES = { commute: '출퇴근', evening: '저녁', weekend: '주말', other: '그 밖' } as const;
type Bundle = keyof typeof BUNDLE_NAMES;

// 막대 위 짧은 숫자: 270 → '4.5h', 0 → '–'
function hoursShort(min: number): string {
  if (min <= 0) return '–';
  const h = Math.round((min / 60) * 10) / 10;
  return `${h}h`;
}

// '10월 19일 – 25일'
function weekText(weekStart: string): string {
  const s = new Date(`${weekStart}T00:00:00Z`);
  const e = new Date(s.getTime() + 6 * 86_400_000);
  const d = (x: Date) => `${x.getUTCMonth() + 1}월 ${x.getUTCDate()}일`;
  return s.getUTCMonth() === e.getUTCMonth() ? `${d(s)} – ${e.getUTCDate()}일` : `${d(s)} – ${d(e)}`;
}

export default function WeekScreen() {
  const c = usePalette();
  const week = useApi((signal) => getWeek('current', signal));
  const [openDay, setOpenDay] = useState<number | null>(null);
  const [mode, setMode] = useState<'summary' | 'timeline'>('summary'); // 타임라인(16번, #36) — '언제 비나요' 칸 안에서 켬
  const [exOpen, setExOpen] = useState(false); // 7 이번 주만 다른 일정(#30)
  const [adj, setAdj] = useState<Adjustment | null>(null); // 11 — 일정을 저장해 틈이 줄었으면 바로(#33)
  const [note, setNote] = useState<string | null>(null);
  const [changeOpen, setChangeOpen] = useState(false); // 이번 주 바꾸기 시트(#131)
  const [ttOpen, setTtOpen] = useState(false); // 이번 주 시간표 바꾸기(#32)
  const [shiftsOpen, setShiftsOpen] = useState(false); // 이번 주 근무표(#31)
  const { me } = useSession();
  const ch = useApi((signal) => getChallenges('current', signal)); // 요약 바 + 챌린지 목록(#131)
  const reloadAll = () => {
    week.reload();
    ch.reload();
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
  const { gap } = week.data;
  const max = Math.max(...gap.days, 1);
  const bundles = (Object.keys(BUNDLE_NAMES) as Bundle[]).filter((k) => gap.bundles[k] > 0);

  const used = ch.data?.usedMinutes ?? null;
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <View style={styles.titleRow}>
          <View style={styles.grow}>
            <Text kind="title">이번 주</Text>
            <Text kind="sub" color="inkSub">
              {weekText(week.data.weekStart)} · {week.data.timetableName}
            </Text>
          </View>
          {/* 이번 주 바꾸기 — 시트 하나(7번 예외 · 근무표 · 이번 주 시간표 · 다음 주부터 시간표 · 쉬어가기) */}
          <Pressable
            onPress={() => setChangeOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="이번 주 바꾸기"
            hitSlop={8}
            style={[styles.changeBtn, { backgroundColor: c.soft }]}
          >
            <Text kind="sub" color="accent">
              바꾸기
            </Text>
          </Pressable>
        </View>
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

        {/* 1 요약 한 카드(토스식, #131): 이번 주 틈 · 챌린지로 정한 것 바 · 요일 7칸(누르면 그날 비는 시간) */}
        <Card>
          <Text kind="sub" color="inkSub">
            이번 주 틈
          </Text>
          <Text kind="title" num>
            {gapText(gap.gapMinutes)}
          </Text>
          {used !== null ? (
            <View style={styles.used}>
              <ProgressBar ratio={gap.gapMinutes ? used / gap.gapMinutes : 0} />
              <Text kind="xs" color="inkSub" num>
                {used > gap.gapMinutes
                  ? `챌린지로 ${minutesKo(used)} · 틈보다 ${minutesKo(used - gap.gapMinutes)} 많아요`
                  : `챌린지로 ${minutesKo(used)} 정함 · 안 정한 틈 ${minutesKo(gap.gapMinutes - used)}`}
              </Text>
            </View>
          ) : null}
          <View style={styles.chart}>
            {gap.days.map((min, d) => {
              const open = openDay === d;
              return (
                <Pressable
                  key={d}
                  onPress={() => setOpenDay(open ? null : d)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  accessibilityLabel={`${DAY_NAMES[d]}요일 틈 ${gapText(min)}, ${open ? '닫기' : '그날 틈 보기'}`}
                  style={[styles.col, open && { backgroundColor: c.soft }]}
                >
                  <Text kind="xs" color={open ? 'accent' : 'inkSub'} num numberOfLines={1}>
                    {hoursShort(min)}
                  </Text>
                  <View style={[styles.colTrack, { backgroundColor: c.track }]}>
                    <View
                      style={[
                        styles.colFill,
                        { height: `${Math.max((min / max) * 100, min > 0 ? 4 : 0)}%`, backgroundColor: c.teum },
                      ]}
                    />
                  </View>
                  <Text kind="sub" color={open ? 'accent' : 'ink'}>
                    {DAY_NAMES[d]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {openDay !== null ? (
            <DayPieces day={openDay} pieces={gap.pieces.filter((p) => p.weekday === openDay)} />
          ) : null}
          {/* 묶음 한 줄(챌린지 '언제'를 고를 때 이 이름) · 기록 타임라인(16번, #36) 켜기 */}
          <View style={styles.foot}>
            <Text kind="xs" color="inkSub" num style={styles.grow}>
              {bundles.map((k) => `${BUNDLE_NAMES[k]} ${hoursShort(gap.bundles[k])}`).join(' · ')}
            </Text>
            <Pressable
              onPress={() => setMode(mode === 'timeline' ? 'summary' : 'timeline')}
              accessibilityRole="button"
              accessibilityState={{ expanded: mode === 'timeline' }}
              hitSlop={8}
            >
              <Text kind="xs" color="accent">
                {mode === 'timeline' ? '타임라인 닫기' : '기록 타임라인'}
              </Text>
            </Pressable>
          </View>
          {mode === 'timeline' ? <Timeline weekStart={week.data.weekStart} pieces={gap.pieces} /> : null}
        </Card>

        {/* 챌린지는 자기 탭으로(#139) — 여기선 정한 시간만 보고 넘어가는 줄 하나 */}
        {ch.data ? (
          <Card>
            <ListRow
              first
              title={`이번 주 챌린지 ${ch.data.challenges.length}개`}
              right={`${minutesKo(ch.data.usedMinutes)} 정함`}
              onPress={() => router.navigate('/challenges')}
            />
          </Card>
        ) : null}
      </ScrollView>
      <Sheet open={changeOpen} onClose={() => setChangeOpen(false)} title="이번 주 바꾸기">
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
          <ListRow
            title="시간표 고치기"
            sub="다음 주부터"
            onPress={() => {
              setChangeOpen(false);
              router.push('/timetable');
            }}
          />
          {!week.data.isRest ? (
            <RestToggle
              onChanged={() => {
                setChangeOpen(false);
                reloadAll();
              }}
            />
          ) : null}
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

// 16 타임라인 — 이번 주 기록(GET /records)과 오늘 묶음(챌린지 목록·서버 시각 차이, 고치기 시트용)을 받아 그린다
function Timeline({ weekStart, pieces }: { weekStart: string; pieces: GapPiece[] }) {
  const [key, setKey] = useState(0);
  const recs = useApi((signal) => getRecords('current', undefined, signal), [key]);
  const today = useApi((signal) => getToday(signal), [key]);
  const [editing, setEditing] = useState<RecordItem | null>(null);
  const [note, setNote] = useState<string | null>(null);
  if (!recs.data || !today.data)
    return <Loading error={recs.error ?? today.error} onRetry={() => setKey((k) => k + 1)} />;
  return (
    <Card>
      <WeekTimeline
        weekStart={weekStart}
        pieces={pieces}
        records={recs.data.records}
        offsetMs={today.data.offsetMs}
        onPick={setEditing}
      />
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

// 그날 틈 목록(30분 이상). "08:00–09:00 출퇴근 · 1시간"
function DayPieces({ day, pieces }: { day: number; pieces: GapPiece[] }) {
  const c = usePalette();
  return (
    <View style={[styles.pieces, { borderColor: c.line }]}>
      <Text kind="xs" color="inkSub">
        {DAY_NAMES[day]}요일 비는 시간
      </Text>
      {pieces.length === 0 ? (
        <Text kind="sub" color="inkSub">
          30분 넘는 틈이 없어요
        </Text>
      ) : (
        pieces.map((p, i) => (
          <View key={i} style={styles.piece}>
            <Text kind="sub" num>
              {clock(p.startMin)}–{p.endMin === 1440 ? '24:00' : clock(p.endMin)}
            </Text>
            <Text kind="sub" color="inkSub" style={styles.grow}>
              {BUNDLE_NAMES[p.bundle]}
            </Text>
            <Text kind="sub" num color="inkSub">
              {gapText(p.endMin - p.startMin)}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.xl, gap: space.m },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  chart: { flexDirection: 'row', gap: 2, marginTop: space.xs },
  col: {
    flex: 1,
    alignItems: 'center',
    gap: space.xs,
    paddingVertical: space.xs,
    borderRadius: radius.s,
    minHeight: 44,
  },
  used: { gap: space.xs, marginTop: space.xs },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.s, marginTop: space.xs },
  changeBtn: { minHeight: 36, paddingHorizontal: space.m, borderRadius: radius.pill, justifyContent: 'center' },
  colTrack: { width: 12, height: 56, borderRadius: radius.pill, overflow: 'hidden', justifyContent: 'flex-end' },
  colFill: { width: '100%', borderRadius: radius.pill },
  pieces: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: space.s,
    gap: space.xs,
  },
  piece: { flexDirection: 'row', gap: space.m, alignItems: 'center' },
  grow: { flex: 1 },
  bundles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, marginTop: space.s },
  bundle: { borderRadius: radius.m, paddingHorizontal: space.m, paddingVertical: space.xs, gap: 0 },
  actions: { gap: 0, marginTop: space.s, alignItems: 'flex-start' },
  modes: { flexDirection: 'row', gap: space.xs },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: space.s, flexWrap: 'wrap' },
});
