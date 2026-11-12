// 6 이번 주 틈 — GET /v1/weeks/current + GET /today(조각별 채운 분) (화면별데이터 6번). 틈이 엔진이라는 게 드러나는 첫 화면.
// (#165 시안 R3) 카드 하나(components/week-ring.tsx): 큰 링(채운 / 이번 주 틈) → 요일 동그라미(누르면 그날 하루 띠) → 세 칸 → 기록 타임라인 버튼.
// 카드 아래 줄 목록: 일정 바꾸기(시트 — 이번 주만: 다른 일정 · 근무표 · 쉬어가기 / 매주: 시간표 고치기) · 지난주 돌아보기(첫 주는 숨김).
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdjustSheet } from '@/components/adjust-sheet';
import { RecordEditSheet } from '@/components/record-edit-sheet';
import { RestBanner, RestToggle } from '@/components/rest-week';
import { Button, Card, ListRow, Loading, Sheet, Text } from '@/components/ui';
import { WeekExceptionsSheet } from '@/components/week-exceptions-sheet';
import { WeekTimeline } from '@/components/week-timeline';
import { WeekTimetableSheet } from '@/components/week-timetable-sheet';
import { WeekShiftsSheet } from '@/components/week-shifts-sheet';
import { DayDots, DayPanel, Trio, WeekCardHead, WeekRing } from '@/components/week-ring';
import { FEATURES } from '@/lib/features';
import { useSession } from '@/lib/session';
import type { Adjustment } from '@/lib/adjust';
import { ApiError, type GapPiece, getChallenges, getWeek } from '@/lib/api';
import { space } from '@/lib/theme';
import { getRecords, getToday, type RecordItem } from '@/lib/records';
import { addDaysIso } from '@/lib/review';
import { kstNowMin } from '@/lib/today-gaps';
import { useApi } from '@/lib/use-api';
import { useLook, usePalette } from '@/lib/use-palette';
import { minutesKo } from '@/lib/time';
import { dayIndex, dayLabel, hoursShort, leftMinutes, nextGapText } from '@/lib/week-view';

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000);
const md = (d: Date) => `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;

// '10월 19일 – 25일'
function weekText(weekStart: string): string {
  const s = addDays(weekStart, 0);
  const e = addDays(weekStart, 6);
  return s.getUTCMonth() === e.getUTCMonth() ? `${md(s)} – ${e.getUTCDate()}일` : `${md(s)} – ${md(e)}`;
}

// 채운 비율 — 조금이라도 채웠으면 0% 대신 '1% 미만'(#165 한 바퀴 — 처음 기록한 날 0% 를 보고 기록이 안 된 줄 앎)
const pctText = (filled: number, gap: number) => {
  const p = Math.floor((filled / gap) * 100);
  return filled > 0 && p === 0 ? '1% 미만' : `${p}%`;
};

export default function WeekScreen() {
  const c = usePalette();
  const look = useLook(); // 간격 설정이 화면 양옆 · 칸 사이도(#161)
  const week = useApi((signal) => getWeek('current', signal));
  const today = useApi((signal) => getToday(signal)); // 요일별 채운 틈 · 오늘 칸 · 서버 시각(#149)
  const chs = useApi((signal) => getChallenges('current', signal)); // 첫 주면 '지난주 돌아보기' 줄을 숨긴다
  const [sel, setSel] = useState<number | null>(null); // 펼친 날(처음엔 닫힘, 같은 날 다시 누르면 닫힘)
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
  const selPieces =
    sel === null ? [] : mapPieces.filter((p) => p.weekday === sel).sort((a, b) => a.startMin - b.startMin);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={[styles.pad, { paddingHorizontal: look.gutter, gap: look.gap }]}>
        <View style={styles.titleRow}>
          <View style={styles.grow}>
            {/* 날짜 · 시간표 이름은 아래 카드 머리에(#165 시안 R3) */}
            <Text kind="title2" accessibilityRole="header">
              이번 주
            </Text>
          </View>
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

        {/* 카드 하나(#165 시안 R3) — 한눈에 = 이번 주 얼마나 채웠나. 0분이면 링 가운데에 이번 주 틈 총량 */}
        <Card style={styles.weekCard}>
          <WeekCardHead title="이번 주 틈" sub={`${weekText(weekStart)} · ${week.data.timetableName}`} />
          <WeekRing
            ratio={ratio}
            big={minutesKo(filledSum || gap.gapMinutes)}
            caption={filledSum ? `채운 시간 · ${pctText(filledSum, gap.gapMinutes)}` : '이번 주 틈'}
            small={sel !== null}
          />
          <DayDots
            gap={gap.days}
            filled={filled}
            dates={dates}
            todayIdx={todayIdx}
            sel={sel}
            onPick={(d) => setSel((v) => (v === d ? null : d))}
          />
          {sel !== null ? (
            <DayPanel
              title={`${dayLabel(sel, todayIdx)} · ${md(addDays(weekStart, sel))}`}
              total={`틈 ${minutesKo(gap.days[sel])}`}
              day={selPieces}
              all={mapPieces}
              today={sel === todayIdx}
              nowMin={t ? nowMin : null}
            />
          ) : null}
          <Trio
            items={[
              filledSum ? ['이번 주 틈', hoursShort(gap.gapMinutes)] : ['채운 시간', '0분'],
              ['남은 틈', hoursShort(leftMinutes(gap.pieces, todayIdx, nowMin))],
              ['다음 틈', nextGapText(gap.pieces, todayIdx, nowMin)],
            ]}
          />
          {/* 기록 타임라인(16번) */}
          <Button kind="secondary" onPress={() => setTimeline((v) => !v)}>
            {timeline ? '타임라인 닫기' : '기록 타임라인 보기'}
          </Button>
        </Card>
        {/* 바꾸기 · 돌아보기는 카드 아래 줄 목록(11-12 도연 '오른쪽 위에 있는 게 맞아?').
            '이번 주만 바꾸기' · '시간표 고치기' 두 줄은 같은 말로 들려서(도연) '일정 바꾸기' 한 줄 → 시트에서 이번 주만 / 매주 제목으로 나눔 */}
        <Card style={styles.listCard}>
          <ListRow
            first
            title="일정 바꾸기"
            right={
              week.data.isRest
                ? '쉬는 중'
                : week.data.exceptions?.length
                  ? `다른 일정 ${week.data.exceptions.length}개`
                  : undefined
            }
            onPress={() => setChangeOpen(true)}
          />
          {chs.data && !chs.data.firstWeek ? (
            <ListRow
              title="지난주 돌아보기"
              right={weekText(addDaysIso(weekStart, -7))}
              onPress={() => router.push({ pathname: '/review', params: { week: addDaysIso(weekStart, -7) } })}
            />
          ) : null}
        </Card>
        {timeline ? <Timeline weekStart={weekStart} pieces={gap.pieces} /> : null}
      </ScrollView>
      <Sheet open={changeOpen} onClose={() => setChangeOpen(false)} title="일정 바꾸기">
        <View>
          <Text kind="sub" color="inkSub" style={styles.sheetNote}>
            이번 주만
          </Text>
          <ListRow
            first
            title="다른 일정 넣기"
            sub="야근 · 여행 · 약속"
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
          <Text kind="sub" color="inkSub" style={[styles.sheetNote, styles.sheetGap]}>
            매주
          </Text>
          <ListRow
            first
            title="시간표 고치기"
            right={week.data.timetableName}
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

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.xl, gap: space.m },
  titleRow: { flexDirection: 'row', alignItems: 'center', minHeight: 34 },
  grow: { flex: 1 },
  listCard: { paddingVertical: space.xs, gap: 0 },
  weekCard: { gap: space.l, paddingTop: 20, paddingBottom: 16 },
  sheetGap: { paddingTop: space.l },
  sheetNote: { paddingBottom: space.s },
});
