// 6 이번 주 틈 — GET /v1/weeks/current + GET /today(조각별 채운 분) (화면별데이터 6번). 틈이 엔진이라는 게 드러나는 첫 화면.
// (#168 시안 v4) 숫자 셋(이번 주 틈 · 채웠어요 · 남은 날) → 한 주 지도(요일 × 시각, 틈만 초록, components/week-map.tsx) → 고른 날 한 줄(조각 칩).
// 처음엔 내일(오늘은 홈 몫). 머리 버튼 둘: [시간표](매주 계속 — 바로 고치기) / [이번 주만](다른 일정 · 근무표 · 쉬어가기). 기록 타임라인(16번)은 아래 링크.
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdjustSheet } from '@/components/adjust-sheet';
import { soft } from '@/components/home-now-list';
import { RecordEditSheet } from '@/components/record-edit-sheet';
import { RestBanner, RestToggle } from '@/components/rest-week';
import { Card, ListRow, Loading, ProgressBar, Pressable, Sheet, Text } from '@/components/ui';
import { WeekExceptionsSheet } from '@/components/week-exceptions-sheet';
import { WeekTimeline } from '@/components/week-timeline';
import { WeekTimetableSheet } from '@/components/week-timetable-sheet';
import { WeekShiftsSheet } from '@/components/week-shifts-sheet';
import { WeekMap } from '@/components/week-map';
import { FEATURES } from '@/lib/features';
import { spanShort } from '@/lib/home-picks';
import { useSession } from '@/lib/session';
import type { Adjustment } from '@/lib/adjust';
import { ApiError, type GapPiece, getWeek } from '@/lib/api';
import { radius, space } from '@/lib/theme';
import { getRecords, getToday, type RecordItem } from '@/lib/records';
import { gapState, kstNowMin } from '@/lib/today-gaps';
import { useApi } from '@/lib/use-api';
import { useEdge, useLook, usePalette } from '@/lib/use-palette';
import { minutesKo } from '@/lib/time';
import { dayIndex, dayLabel, daysLeft, defaultDay } from '@/lib/week-view';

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
  const edge = useEdge(); // 직접 그린 흰 상자도 카드 테두리(#156)
  const week = useApi((signal) => getWeek('current', signal));
  const today = useApi((signal) => getToday(signal)); // 요일별 채운 틈 · 오늘 칸 · 서버 시각(#149)
  const [picked, setPicked] = useState<number | null>(null); // 고른 날(없으면 내일)
  const [openedAt] = useState(() => Date.now()); // 고른 날이 오늘일 때 지난/지금 조각 — 열 때 기준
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
  const sel = picked ?? defaultDay(todayIdx);
  const nowMin = t ? kstNowMin(openedAt, t.offsetMs) : 0;
  const selPieces = gap.pieces.filter((p) => p.weekday === sel);
  const mapPieces = t?.weekPieces?.length
    ? t.weekPieces
    : gap.pieces.map((p) => ({ weekday: p.weekday, startMin: p.startMin, endMin: p.endMin, filledMinutes: 0 }));
  const filledSum = filled ? filled.reduce((a, b) => a + b, 0) : 0;
  const dates = [0, 1, 2, 3, 4, 5, 6].map((d) => addDays(weekStart, d).getUTCDate());
  const filledOf = (p: GapPiece) =>
    mapPieces.find((x) => x.weekday === p.weekday && x.startMin === p.startMin)?.filledMinutes ?? 0;
  const tone = (p: GapPiece) =>
    todayIdx === null || sel > todayIdx ? 'later' : sel < todayIdx ? 'past' : gapState(p, nowMin);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={[styles.pad, { paddingHorizontal: look.gutter, gap: look.gap }]}>
        <View style={styles.titleRow}>
          <View style={styles.grow}>
            <Text kind="title2" accessibilityRole="header">
              이번 주
            </Text>
            <Text kind="xs" color="inkSub">
              {weekText(weekStart)} · {week.data.timetableName}
            </Text>
          </View>
          {/* 시간표(매주 계속)와 이번 주만(다른 일정 · 근무표 · 쉬어가기)을 나눔(#168, 도연 "섞여서 헷갈려") */}
          <Pressable
            onPress={() => router.push('/timetable')}
            accessibilityRole="button"
            accessibilityLabel="시간표 고치기"
            hitSlop={6}
            style={[styles.changeBtn, edge]}
          >
            <Text kind="sub" style={styles.bold}>
              시간표
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setChangeOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="이번 주만 바꾸기"
            hitSlop={6}
            style={[styles.changeBtn, edge]}
          >
            <Text kind="sub" style={styles.bold}>
              이번 주만 ▾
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

        {/* 위 요약 한 줄 + 바(#174) — 숫자 셋 대신 '얼마나 했나'가 한눈에. 남은 날은 오른쪽 작게 */}
        <Card style={styles.sumCard}>
          <View style={styles.sumHead}>
            <Text kind="xs" color="inkSub" style={styles.grow}>
              이번 주 틈 안에서
            </Text>
            <Text kind="xs" color="inkSub" num>{`남은 날 ${daysLeft(todayIdx)}일`}</Text>
          </View>
          <View style={styles.sumRow}>
            <Text kind="title2" num color="teum">
              {filled ? minutesKo(filledSum) : '0분'}
            </Text>
            <Text kind="sub" color="inkSub" num style={styles.grow}>
              {`/ ${minutesKo(gap.gapMinutes)} 채움${gap.gapMinutes ? ` · ${pctText(filledSum, gap.gapMinutes)}` : ''}`}
            </Text>
          </View>
          <ProgressBar ratio={gap.gapMinutes ? Math.min(1, filledSum / gap.gapMinutes) : 0} />
        </Card>

        {/* 하루 띠(#174) — 요일 7줄 × 7–24시 가로 막대 */}
        <Card style={styles.mapCard}>
          <WeekMap
            pieces={mapPieces}
            days={gap.days}
            filled={filled}
            dates={dates}
            todayIdx={todayIdx}
            nowMin={t ? nowMin : null}
            sel={sel}
            onPick={setPicked}
          />
        </Card>

        {/* 고른 날 한 줄 — 가로 막대 대신 조각 칩(채운 양) */}
        <Card style={styles.dayCard}>
          <View style={styles.dayHead} accessibilityLiveRegion="polite">
            <Text kind="strong">{`${dayLabel(sel, todayIdx)} · ${md(addDays(weekStart, sel))}`}</Text>
            <Text kind="xs" color="inkSub" num style={styles.grow}>
              {`틈 ${minutesKo(gap.days[sel])}`}
            </Text>
          </View>
          {selPieces.length === 0 ? (
            <Text kind="sub" color="inkSub">
              30분 넘는 틈이 없어요
            </Text>
          ) : (
            <View style={styles.chips}>
              {selPieces.map((p) => {
                const st = tone(p);
                const f = filledOf(p);
                const full = f >= p.endMin - p.startMin;
                return (
                  <View
                    key={p.startMin}
                    style={[
                      styles.pc,
                      { backgroundColor: full ? c.teum : soft(c.teum), opacity: st === 'past' && !f ? 0.5 : 1 },
                    ]}
                  >
                    <Text kind="sub" num color={full ? 'onAccent' : 'teum'} style={styles.bold}>
                      {`${st === 'now' ? '지금 ' : ''}${spanShort(p.startMin, p.endMin)}`}
                    </Text>
                    <Text kind="xs" num color={full ? 'onAccent' : 'teum'}>
                      {f ? `${minutesKo(f)} 채움` : minutesKo(p.endMin - p.startMin)}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
        </Card>

        {/* 기록 타임라인(16번) — 숨김 링크 */}
        <Pressable
          onPress={() => setTimeline((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: timeline }}
          hitSlop={8}
          style={styles.link}
        >
          <Text kind="xs" color="inkSub">
            {timeline ? '타임라인 닫기' : '기록 타임라인 ›'}
          </Text>
        </Pressable>
        {timeline ? <Timeline weekStart={weekStart} pieces={gap.pieces} /> : null}
      </ScrollView>
      <Sheet open={changeOpen} onClose={() => setChangeOpen(false)} title="이번 주만">
        <View>
          <Text kind="xs" color="inkSub" style={styles.sheetNote}>
            다음 주엔 원래 시간표로 돌아가요
          </Text>
          <ListRow
            first
            title="다른 일정 넣기"
            sub="야근 · 여행 · 약속 — 그날만 틈이 줄어요"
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
  bold: { fontWeight: '600' },
  dim: { opacity: 0.6 },
  center: { textAlign: 'center' },
  changeBtn: { minHeight: 32, paddingHorizontal: space.m, borderRadius: radius.pill, justifyContent: 'center' },
  sumCard: { gap: space.xs },
  sumHead: { flexDirection: 'row', alignItems: 'center' },
  sumRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  mapCard: { paddingHorizontal: 0, paddingVertical: space.s },
  dayCard: { gap: space.s },
  dayHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pc: {
    borderRadius: radius.m,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  sheetNote: { paddingBottom: space.s },
  link: { alignSelf: 'flex-end', minHeight: 32, justifyContent: 'center' },
});
