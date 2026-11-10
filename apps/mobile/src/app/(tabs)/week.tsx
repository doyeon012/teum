// 6 이번 주 틈 — GET /v1/weeks/current (화면별데이터 6번). 틈이 엔진이라는 게 드러나는 첫 화면.
// (#149 시안 v2) 이번 주 = 남은 날 계획: 카드 하나 — 막대 7개(높이 = 그날 틈, 초록 = 그날 채운 틈) + 고른 날 한 줄(‹ › + 그날 틈 조각).
// 처음엔 내일(오늘은 홈 몫). 숫자(이번 주 틈 · 정한 시간 · 묶음)는 막대가 이미 보여줘서 뺐다. 기록 타임라인(16번)은 카드 아래 링크.
// '바꾸기'는 제목 옆 버튼 → 시트(7번 예외 · 근무표 · 이번 주 시간표 · 다음 주부터 시간표 · 쉬어가기).
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdjustSheet } from '@/components/adjust-sheet';
import { soft } from '@/components/home-now-list';
import { RecordEditSheet } from '@/components/record-edit-sheet';
import { RestBanner, RestToggle } from '@/components/rest-week';
import { Card, ListRow, Loading, Pressable, Sheet, Text } from '@/components/ui';
import { WeekExceptionsSheet } from '@/components/week-exceptions-sheet';
import { WeekTimeline } from '@/components/week-timeline';
import { WeekTimetableSheet } from '@/components/week-timetable-sheet';
import { WeekShiftsSheet } from '@/components/week-shifts-sheet';
import { FEATURES } from '@/lib/features';
import { spanShort } from '@/lib/home-picks';
import { useSession } from '@/lib/session';
import type { Adjustment } from '@/lib/adjust';
import { ApiError, type GapPiece, getWeek } from '@/lib/api';
import { radius, space } from '@/lib/theme';
import { DAY_NAMES, gapText } from '@/lib/timetable-draft';
import { getRecords, getToday, type RecordItem } from '@/lib/records';
import { gapState, kstNowMin } from '@/lib/today-gaps';
import { useApi } from '@/lib/use-api';
import { useEdge, useLook, usePalette } from '@/lib/use-palette';
import { dayIndex, dayLabel, defaultDay, hoursShort } from '@/lib/week-view';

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
  const max = Math.max(...gap.days, 1);
  const t = today.data && today.data.weekStart === weekStart ? today.data : null;
  const todayIdx = t ? dayIndex(weekStart, t.date) : null;
  const filled = t?.weekFilledMinutes ?? null;
  const sel = picked ?? defaultDay(todayIdx);
  const nowMin = t ? kstNowMin(openedAt, t.offsetMs) : 0;
  const selPieces = gap.pieces.filter((p) => p.weekday === sel);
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
          {/* 이번 주 바꾸기 — 시트 하나(7번 예외 · 근무표 · 이번 주 시간표 · 다음 주부터 시간표 · 쉬어가기) */}
          <Pressable
            onPress={() => setChangeOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="이번 주 바꾸기"
            hitSlop={8}
            style={[styles.changeBtn, edge]}
          >
            <Text kind="sub" style={styles.bold}>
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

        {/* 카드 하나: 막대 7개 + 고른 날 한 줄 */}
        <Card style={styles.card}>
          <View style={styles.strip}>
            {gap.days.map((min, d) => {
              const on = sel === d;
              const past = todayIdx !== null && d < todayIdx;
              const f = filled ? Math.min(1, min > 0 ? filled[d] / min : 0) : 0;
              return (
                <Pressable
                  key={d}
                  onPress={() => setPicked(d)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${DAY_NAMES[d]}요일 틈 ${gapText(min)}${filled && filled[d] ? `, ${gapText(filled[d])} 채움` : ''}`}
                  style={[styles.col, on && { backgroundColor: soft(c.teum) }]}
                >
                  <Text
                    kind="xs"
                    color={on ? 'teum' : 'inkSub'}
                    num
                    numberOfLines={1}
                    style={[styles.bold, past && !on && styles.dim]}
                  >
                    {hoursShort(min)}
                  </Text>
                  <View style={styles.colBox}>
                    <View
                      style={[
                        styles.track,
                        {
                          height: `${Math.max((min / max) * 100, min > 0 ? 6 : 0)}%`,
                          backgroundColor: on ? soft(c.teum) : c.soft,
                          opacity: past && !on ? 0.55 : 1,
                        },
                      ]}
                    >
                      <View style={[styles.fill, { height: `${f * 100}%`, backgroundColor: c.teum }]} />
                    </View>
                  </View>
                  <Text kind="sub" color={on ? 'teum' : 'ink'} style={styles.bold}>
                    {DAY_NAMES[d]}
                  </Text>
                  <Text kind="xs" color={on ? 'teum' : 'inkSub'} num>
                    {addDays(weekStart, d).getUTCDate()}
                  </Text>
                  {/* 오늘은 강조하지 않고 작은 점만(오늘은 홈 몫) */}
                  <View style={[styles.dot, { backgroundColor: d === todayIdx ? c.inkSub : 'transparent' }]} />
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.daysel, { borderTopColor: c.line }]}>
            <View style={styles.navRow}>
              <Pressable
                onPress={() => setPicked(Math.max(0, sel - 1))}
                disabled={sel <= 0}
                accessibilityRole="button"
                accessibilityLabel="앞 날"
                style={[styles.dnav, { backgroundColor: c.soft, opacity: sel <= 0 ? 0.3 : 1 }]}
              >
                <Text kind="strong">‹</Text>
              </Pressable>
              <View style={styles.navMid} accessibilityLiveRegion="polite">
                <Text kind="row">{dayLabel(sel, todayIdx)}</Text>
                <Text kind="xs" color="inkSub" num>
                  {`${md(addDays(weekStart, sel))} · 틈 ${gapText(gap.days[sel])}`}
                </Text>
              </View>
              <Pressable
                onPress={() => setPicked(Math.min(6, sel + 1))}
                disabled={sel >= 6}
                accessibilityRole="button"
                accessibilityLabel="다음 날"
                style={[styles.dnav, { backgroundColor: c.soft, opacity: sel >= 6 ? 0.3 : 1 }]}
              >
                <Text kind="strong">›</Text>
              </Pressable>
            </View>
            {selPieces.length === 0 ? (
              <Text kind="sub" color="inkSub" style={styles.center}>
                30분 넘는 틈이 없어요
              </Text>
            ) : (
              <View style={styles.seg}>
                {selPieces.map((p) => {
                  const st = tone(p);
                  return (
                    <View key={p.startMin} style={[styles.hs, { flex: p.endMin - p.startMin }]}>
                      <View
                        style={[
                          styles.hb,
                          {
                            backgroundColor: st === 'past' ? c.line : c.teum,
                            opacity: st === 'later' ? 0.75 : 1,
                          },
                        ]}
                      />
                      <Text
                        kind="xs"
                        color={st === 'now' ? 'teum' : 'inkSub'}
                        num
                        numberOfLines={1}
                        style={st === 'past' && styles.dim}
                      >
                        {st === 'now' ? '지금 ' : ''}
                        {spanShort(p.startMin, p.endMin)}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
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

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.xl, gap: space.m },
  titleRow: { flexDirection: 'row', alignItems: 'center', minHeight: 34 },
  grow: { flex: 1 },
  bold: { fontWeight: '600' },
  dim: { opacity: 0.6 },
  center: { textAlign: 'center' },
  changeBtn: { minHeight: 32, paddingHorizontal: space.m, borderRadius: radius.pill, justifyContent: 'center' },
  card: { gap: space.m },
  strip: { flexDirection: 'row', gap: 2, marginHorizontal: -6 },
  col: { flex: 1, alignItems: 'center', gap: space.xs, paddingVertical: space.xs, borderRadius: radius.l },
  colBox: { width: 20, height: 52, justifyContent: 'flex-end' },
  track: { width: '100%', borderRadius: 6, overflow: 'hidden', justifyContent: 'flex-end' },
  fill: { width: '100%' },
  dot: { width: 4, height: 4, borderRadius: 2 },
  daysel: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.m, gap: space.s },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  navMid: { flex: 1, minWidth: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'baseline', gap: 6 },
  dnav: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', gap: space.xs },
  hs: { minWidth: 0, gap: 6 },
  hb: { height: 10, borderRadius: 5 },
  link: { alignSelf: 'flex-end', minHeight: 32, justifyContent: 'center' },
});
