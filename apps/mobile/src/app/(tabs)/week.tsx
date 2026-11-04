// 6 이번 주 틈 — GET /v1/weeks/current (화면별데이터 6번, grill 10-23). 틈이 엔진이라는 게 드러나는 첫 화면.
// 숫자 + 계산식 · 요일별 막대(누르면 그날 틈 목록이 아래에 펼쳐짐, 화면 하나 더 안 만듦) · 묶음 · 7번 예외 · 8번 챌린지 · 쉬어가기(#34).
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdjustSheet } from '@/components/adjust-sheet';
import { RecordEditSheet } from '@/components/record-edit-sheet';
import { RestBanner, RestToggle } from '@/components/rest-week';
import { Button, Card, Chip, Loading, Pressable, Text } from '@/components/ui';
import { WeekExceptionsSheet } from '@/components/week-exceptions-sheet';
import { WeekTimeline } from '@/components/week-timeline';
import { WeekTimetableSheet } from '@/components/week-timetable-sheet';
import { WeekShiftsSheet } from '@/components/week-shifts-sheet';
import { useSession } from '@/lib/session';
import type { Adjustment } from '@/lib/adjust';
import { ApiError, type GapPiece, getWeek } from '@/lib/api';
import { radius, space } from '@/lib/theme';
import { clock, DAY_NAMES, gapText } from '@/lib/timetable-draft';
import { getRecords, getToday, type RecordItem } from '@/lib/records';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

const BUNDLE_NAMES = { commute: '출퇴근', evening: '저녁', weekend: '주말', other: '그 밖' } as const;
type Bundle = keyof typeof BUNDLE_NAMES;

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
  const [mode, setMode] = useState<'summary' | 'timeline'>('summary'); // 요약 ↔ 타임라인(16번, #36)
  const [exOpen, setExOpen] = useState(false); // 7 이번 주만 다른 일정(#30)
  const [adj, setAdj] = useState<Adjustment | null>(null); // 11 — 일정을 저장해 틈이 줄었으면 바로(#33)
  const [note, setNote] = useState<string | null>(null);
  const [ttOpen, setTtOpen] = useState(false); // 이번 주 시간표 바꾸기(#32)
  const [shiftsOpen, setShiftsOpen] = useState(false); // 이번 주 근무표(#31)
  const { me } = useSession();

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

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <Text kind="title">이번 주 틈</Text>
        <View style={styles.subRow}>
          <Text kind="sub" color="inkSub">
            {weekText(week.data.weekStart)} · 시간표: {week.data.timetableName}
          </Text>
          {!week.data.finalizedAt ? (
            <Pressable
              onPress={() => setTtOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="이번 주 시간표 바꾸기"
              hitSlop={8}
            >
              <Text kind="sub" color="accent">
                바꾸기
              </Text>
            </Pressable>
          ) : null}
        </View>
        {week.data.isRest ? (
          <Card>
            <RestBanner onChanged={week.reload} />
          </Card>
        ) : null}
        {note ? (
          <Text kind="sub" color="accent" accessibilityLiveRegion="polite">
            {note}
          </Text>
        ) : null}
        <View style={styles.modes}>
          <Chip label="요약" on={mode === 'summary'} onPress={() => setMode('summary')} />
          <Chip label="타임라인" on={mode === 'timeline'} onPress={() => setMode('timeline')} />
        </View>

        {mode === 'timeline' ? (
          <Timeline weekStart={week.data.weekStart} pieces={gap.pieces} />
        ) : (
          <>
            {/* 1 총량 + 계산식 — 숫자가 이상하면 바로 의심할 수 있게 */}
            <Card>
              <Text kind="hero" num>
                {gapText(gap.gapMinutes)}
              </Text>
              <Text kind="sub" color="inkSub" num>
                깨어 있는 {gapText(gap.awakeMinutes)} − 고정·쉬기 {gapText(gap.fixedMinutes)}
              </Text>
            </Card>

            {/* 2 요일별 막대 — 요일마다 다르다 → 주간 단위인 이유. 누르면 그날 틈 목록 */}
            <Card>
              {gap.days.map((min, d) => {
                const open = openDay === d;
                const pieces = gap.pieces.filter((p) => p.weekday === d);
                return (
                  <View key={d}>
                    <Pressable
                      onPress={() => setOpenDay(open ? null : d)}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: open }}
                      accessibilityLabel={`${DAY_NAMES[d]}요일 틈 ${gapText(min)}, ${open ? '닫기' : '그날 틈 보기'}`}
                      style={styles.dayRow}
                    >
                      <Text kind="strong" style={styles.dayName}>
                        {DAY_NAMES[d]}
                      </Text>
                      <View style={[styles.track, { backgroundColor: c.track }]}>
                        <View style={[styles.fill, { width: `${(min / max) * 100}%`, backgroundColor: c.accent }]} />
                      </View>
                      <Text kind="sub" num style={styles.dayMin}>
                        {gapText(min)}
                      </Text>
                    </Pressable>
                    {open ? <DayPieces pieces={pieces} /> : null}
                  </View>
                );
              })}
            </Card>

            {/* 3 묶음 — 챌린지 "언제"를 고를 때 이 이름에서 고른다 */}
            {bundles.length ? (
              <Card>
                <View style={styles.bundles}>
                  {bundles.map((k) => (
                    <View key={k} style={[styles.bundle, { backgroundColor: c.soft }]}>
                      <Text kind="sub" color="accent">
                        {BUNDLE_NAMES[k]}
                      </Text>
                      <Text kind="strong" color="accent" num>
                        {gapText(gap.bundles[k])}
                      </Text>
                    </View>
                  ))}
                </View>
                {/* 묶음이 뭔지 한 줄(#97, 11-02 도연 "저녁 주말 그밖 이건 뭐야?") */}
                <Text kind="xs" color="inkSub">
                  출퇴근 = 출퇴근으로 넣은 시간 · 저녁 = 평일 17시 뒤 · 주말 = 토·일 · 그 밖 = 나머지. 쉬는 날·쉬기는
                  틈에서 빼요(시간표에서 고름)
                </Text>
              </Card>
            ) : null}

            {/* 4 이번 주만 다른 일정(7번) · 5 챌린지(8번) · 6 쉬어가기(#34 — 쉬는 중이면 위 한 줄에 '다시 시작') */}
            <View style={styles.actions}>
              <Button kind="secondary" onPress={() => setExOpen(true)}>
                {`이번 주만 다른 일정${week.data.exceptions?.length ? ` · ${week.data.exceptions.length}개` : ''}`}
              </Button>
              {me?.types?.includes('shift') || week.data.shifts.length ? (
                <Button kind="secondary" onPress={() => setShiftsOpen(true)} disabled={!!week.data.finalizedAt}>
                  {`이번 주 근무표${week.data.shifts.length ? ` · ${week.data.shifts.map((s) => s.code).join(' ')}` : ''}`}
                </Button>
              ) : null}
              <Button onPress={() => router.navigate('/challenges')}>챌린지 정하러 가기</Button>
              <Button kind="text" onPress={() => router.push('/timetable')}>
                시간표 고치기 (다음 주부터)
              </Button>
              {!week.data.isRest ? <RestToggle onChanged={week.reload} /> : null}
            </View>
          </>
        )}
      </ScrollView>
      {exOpen ? (
        <WeekExceptionsSheet
          weekStart={week.data.weekStart}
          initial={week.data.exceptions ?? []}
          onClose={() => setExOpen(false)}
          onSaved={() => {
            setExOpen(false);
            week.reload();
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
            week.reload();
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
            week.reload();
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
            week.reload();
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
function DayPieces({ pieces }: { pieces: GapPiece[] }) {
  const c = usePalette();
  return (
    <View style={[styles.pieces, { borderColor: c.line }]}>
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
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 44 },
  dayName: { width: 20 },
  track: { flex: 1, height: 10, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
  dayMin: { width: 84, textAlign: 'right' },
  pieces: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: space.s,
    paddingLeft: 20 + space.m,
    gap: space.xs,
  },
  piece: { flexDirection: 'row', gap: space.m, alignItems: 'center' },
  grow: { flex: 1 },
  bundles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  bundle: { borderRadius: radius.m, paddingHorizontal: space.m, paddingVertical: space.s, gap: 2 },
  actions: { gap: space.s, marginTop: space.s },
  modes: { flexDirection: 'row', gap: space.xs },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: space.s, flexWrap: 'wrap' },
});
