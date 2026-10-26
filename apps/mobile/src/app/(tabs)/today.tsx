// 9 오늘(홈) — GET /today 한 장(화면별데이터 9번). 앱을 열면 바로 여기, 3초 안에 기록하고 닫는다.
// 오늘 틈 + 남은 틈 + 연속 → 제안 한 줄 → 진행 3개(+접힘) → 챌린지 고르기 → +5/+15/+30/+60 · 방금 끝(횟수면 +1/+2/+3) → 토스트 되돌리기.
// 빈 상태(19번): 시간표 없음 → 3번, 챌린지 없음 → 챌린지 탭. 고치기(10번 시트)는 토스트 '고치기' 또는 진행 카드 → 이번 주 기록 목록 → 한 줄. 타이머·조정안·쉬어가기는 ⑥·④.
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RecordEditSheet } from '@/components/record-edit-sheet';
import { Button, Card, Chip, Empty, Loading, Pressable, ProgressBar, QuickAdd, Text, Toast } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { createRecord, deleteRecord, getRecords, getToday, type RecordItem, type TodayChallenge } from '@/lib/records';
import { clockKo, minutesKo } from '@/lib/time';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

const TIME_OPTIONS = [5, 15, 30, 60].map((v) => ({ label: `+${v}분`, value: v }));
const COUNT_OPTIONS = [1, 2, 3].map((v) => ({ label: `+${v}회`, value: v }));
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

function dateText(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${WEEKDAY[d.getUTCDay()]}요일`;
}

export default function TodayScreen() {
  const c = usePalette();
  const today = useApi((signal) => getToday(signal));
  const [picked, setPicked] = useState<string | null>(null); // 고른 챌린지(없으면 마지막 기록 것)
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // 두 번 탭이 같은 렌더 안에 들어와도 한 번만(리뷰 10-26)
  const [toast, setToast] = useState<{ text: string; recordId: string | null } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [openList, setOpenList] = useState<string | null>(null); // 기록 목록을 펼친 챌린지
  const [editing, setEditing] = useState<RecordItem | null>(null); // 10번 시트
  const [listKey, setListKey] = useState(0); // 저장·삭제 뒤 펼친 목록 다시

  // 다른 탭에서 챌린지를 바꾸고 돌아오면 다시
  const focused = useRef(false);
  const { reload } = today;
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
            <Empty title="시간표를 먼저 넣어요" body="시간표가 있어야 오늘 틈이 나와요" action={{ label: '시간표 넣기', onPress: () => router.push('/timetable') }} />
          ) : (
            <Empty
              title="아직 정한 챌린지가 없어요"
              body={d.todayGapMinutes !== null ? `오늘 틈 ${minutesKo(d.todayGapMinutes)}. 이 중 얼마를 쓸지 정해 보세요` : undefined}
              action={{ label: '챌린지 정하기', onPress: () => router.navigate('/challenges') }}
            />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const current = d.challenges.find((x) => x.id === (picked ?? d.lastChallengeId)) ?? d.challenges[0];
  const top = showAll ? d.challenges : d.challenges.slice(0, 3);
  const rest = d.challenges.length - 3;

  const record = async (body: { minutes?: number; qty?: number }) => {
    if (!current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr(null);
    try {
      const res = await createRecord({ challengeId: current.id, ...body });
      const overlap = res.warnings.some((w) => w.code === 'OVERLAP');
      const late = res.warnings.some((w) => w.code === 'LATE_FOR_FINALIZED');
      const isCountNow = current.measure !== 'time' || current.isHabit;
      const label = isCountNow ? `${res.record.qty}회` : minutesKo(res.record.minutes); // 서버가 저장한 값으로(방금 끝 추정과 어긋나지 않게)
      setToast({ text: `${current.name} ${label} 기록했어요${overlap ? ' · 겹치는 기록이 있어요' : ''}${late ? ' · 이미 확정된 기간이라 점수에는 안 들어가요' : ''}`, recordId: res.record.id });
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
    setToast(null);
    if (!id) return;
    try {
      await deleteRecord(id);
      reload();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '되돌리지 못했어요');
    }
  };

  const isCount = current && (current.measure !== 'time' || current.isHabit);
  const justEnded = current && !isCount ? `방금 끝 · ${minutesKo(current.estimateMinutes)}` : null;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        {/* 1 오늘 틈 + 연속 */}
        <View style={styles.head}>
          <Text kind="title">{dateText(d.date)}</Text>
          <Text kind="sub" color="inkSub" num>
            오늘 틈 {minutesKo(d.todayGapMinutes ?? 0)} · 이번 주 남은 틈 {minutesKo(d.weekRemainingMinutes ?? 0)}
          </Text>
          {d.streakWeeks > 0 ? (
            <Text kind="xs" color="accent" num>
              {d.streakWeeks}주 연속 이어가는 중
            </Text>
          ) : null}
        </View>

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

        {/* 2 제안 한 줄 — 지금 틈 구간에 '언제'로 걸린 챌린지가 있을 때만 */}
        {d.suggestion ? (
          <Text kind="sub" color="inkSub">
            {d.suggestion}
          </Text>
        ) : null}

        {/* 3 진행률 — 오늘 할 만한 것 3개, 나머지 접힘 */}
        <Card>
          {top.map((ch) => (
            <View key={ch.id}>
              <ProgressRow ch={ch} open={openList === ch.id} onPress={() => setOpenList(openList === ch.id ? null : ch.id)} />
              {openList === ch.id ? <RecordsList challengeId={ch.id} listKey={listKey} isCount={ch.measure !== 'time' || ch.isHabit} onPick={setEditing} /> : null}
            </View>
          ))}
          {rest > 0 ? (
            <Button kind="text" onPress={() => setShowAll((v) => !v)}>
              {showAll ? '접기' : `나머지 ${rest}개 ⌄`}
            </Button>
          ) : null}
        </Card>

        {/* 4·5·6 고르기 + 바로 저장 */}
        <Card>
          <Text kind="strong">기록</Text>
          <View style={styles.chips}>
            {d.challenges.map((ch) => (
              <Chip key={ch.id} label={ch.name} on={current?.id === ch.id} onPress={() => setPicked(ch.id)} />
            ))}
          </View>
          {current ? (
            <>
              <QuickAdd
                options={isCount ? (current.isHabit ? COUNT_OPTIONS.slice(0, 1) : COUNT_OPTIONS) : TIME_OPTIONS}
                disabled={busy}
                onPick={(v) => void (isCount ? record({ qty: v }) : record({ minutes: v }))}
              />
              {justEnded ? (
                <Pressable
                  onPress={() => void record({})}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`${justEnded} 기록`}
                  style={[styles.justEnded, { borderColor: c.track }]}
                >
                  <Text kind="strong" color="accent">
                    {justEnded}
                  </Text>
                </Pressable>
              ) : null}
            </>
          ) : null}
          {err ? (
            <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
              {err}
            </Text>
          ) : null}
        </Card>
      </ScrollView>
      <Toast
        message={toast?.text ?? null}
        nonce={toast?.recordId ?? null}
        action={toast?.recordId ? '되돌리기' : undefined}
        onAction={() => void undo()}
        action2={toast?.recordId ? '고치기' : undefined}
        onAction2={() => void editLast()}
        onDismiss={() => setToast(null)}
      />
      {editing ? (
        <RecordEditSheet key={editing.id} record={editing} challenges={d.challenges} today={d.date} weekStart={d.weekStart} onClose={() => setEditing(null)} onSaved={afterEdit} onConflict={() => setListKey((k) => k + 1)} />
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
        <Text kind="strong" style={styles.grow}>
          {ch.name}
        </Text>
        <Text kind="sub" color="inkSub" num>
          {ch.target ? `${fmt(ch.progress)} / ${fmt(ch.target)}` : `${fmt(ch.progress)} · 목표 없음`}
        </Text>
      </View>
      {ch.target ? (
        <View accessible={false} importantForAccessibility="no-hide-descendants">
          <ProgressBar ratio={ratio} />
        </View>
      ) : null}
    </Pressable>
  );
}

// 이번 주 그 챌린지 기록 목록 — "07:42–08:12 · 30분", 횟수는 "08:12 · 2회". 한 줄 누르면 10번 시트.
function RecordsList({ challengeId, listKey, isCount, onPick }: { challengeId: string; listKey: number; isCount: boolean; onPick: (r: RecordItem) => void }) {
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
        <Pressable key={r.id} onPress={() => onPick(r)} accessibilityRole="button" accessibilityLabel={`${clockKo(r.endedAt)} 기록 고치기`} style={styles.recordRow}>
          <Text kind="sub" num style={styles.grow}>
            {isCount ? `${clockKo(r.endedAt)} · ${r.qty}회` : `${clockKo(r.startedAt)}–${clockKo(r.endedAt)} · ${minutesKo(r.minutes)}`}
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
  pad: { paddingHorizontal: space.l, paddingVertical: space.xl, gap: space.m, paddingBottom: 96 },
  head: { gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  progress: { gap: space.xs, paddingVertical: space.xs },
  progressHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  grow: { flex: 1 },
  listPad: { marginLeft: space.s, paddingLeft: space.m, borderLeftWidth: 2, gap: 2 },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 40 },
  prompt: { flexDirection: 'row', alignItems: 'center', gap: space.s, borderWidth: 1, borderRadius: 16, padding: space.l, minHeight: 56 },
  justEnded: { minHeight: 48, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
