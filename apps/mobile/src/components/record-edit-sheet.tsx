// 10 기록 수정 시트 — "방금 끝" 추정이 틀렸을 때 홈을 벗어나지 않고 고친다(스토리보드 10번).
// 시간 기록은 시작–끝(시간표와 같은 15분 칸 고르기, #165 2차 — 예전 '끝 시각 ± + 길이 ±'는 19→22시에 + 를 세 번). 횟수는 끝 시각 + 개수.
// 겹치면 경고만, 삭제는 한 번 더 누르면. 저장은 PATCH 한 번, baseRev 가 어긋나면 서버본으로 바꾸고 알림.
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { TimePick, TimeRangePick } from '@/components/time-range-pick';
import { Button, Chip, Pressable, Section, Sheet, Text } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { deleteRecord, patchRecord, type RecordItem, type RecordResult, type TodayChallenge } from '@/lib/records';
import { minutesKo } from '@/lib/time';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

const DAY_MS = 86_400_000;
const KST = 9 * 3_600_000;

export const kstDateOf = (ms: number) => new Date(ms + KST).toISOString().slice(0, 10);
export const midnight = (date: string) => Date.parse(`${date}T00:00:00+09:00`);
export const minOf = (ms: number, date: string) => Math.floor((ms - midnight(date)) / 60_000); // 그날 0시부터 분(다음 날이면 1440 넘음)
export function dayLabel(date: string, today: string): string {
  const diff = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY_MS);
  if (diff === 0) return '오늘';
  if (diff === 1) return '어제';
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${['일', '월', '화', '수', '목', '금', '토'][d.getUTCDay()]}`;
}
function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}
// 고를 수 있는 날 — 오늘부터 지난 주 월요일까지(서버가 받는 범위)
export const recordDays = (today: string, weekStart: string) =>
  Array.from({ length: 14 }, (_, i) => addDays(today, -i)).filter((d) => d >= addDays(weekStart, -7));

export function RecordEditSheet({
  record,
  challenges,
  today,
  weekStart,
  onClose,
  onSaved,
  onConflict,
}: {
  record: RecordItem | null; // null 이면 닫힘
  challenges: TodayChallenge[];
  today: string; // KST 오늘
  weekStart: string; // 이번 주 월요일 — 지난 주 월요일까지 고를 수 있다
  onClose: () => void;
  onSaved: (text: string) => void;
  onConflict: () => void; // 목록을 다시 불러오게(옛 rev 로 다시 열지 않게)
}) {
  // 열릴 때마다 새 상태가 되게 key 로 다시 만든다(부모에서 key={record.id}).
  // base = 지금 서버본. 손대지 않은 칸은 보내지 않는다 — 끝 시각을 5분에 맞춰 반올림해 보내면 안 고친 기록도 몇 분씩 밀려서(리뷰 10-26).
  // 시각은 절대 시각(ms)으로 들고, 화면에선 시간 기록이면 시작 날 기준 · 횟수면 끝 날 기준으로 보인다(자정 넘는 기록도 그대로).
  // touched = 시각을 손댔을 때만 보낸다(초까지 있는 원래 시각을 분으로 잘라 보내지 않게).
  const [base, setBase] = useState(record);
  const [challengeId, setChallengeId] = useState(base?.challengeId ?? '');
  const [startMs, setStartMs] = useState(() => (base ? Date.parse(base.startedAt) : 0));
  const [endMs, setEndMs] = useState(() => (base ? Date.parse(base.endedAt) : 0));
  const [touched, setTouched] = useState(false);
  const [qty, setQty] = useState(base?.qty ?? 1);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const ch = challenges.find((x) => x.id === challengeId) ?? null;
  const isCount = !!ch && (ch.measure !== 'time' || ch.isHabit);
  const showLength = !isCount || ch?.measure === 'count_min'; // 길이가 있는 기록 → 시작–끝
  const date = kstDateOf(showLength ? startMs : endMs); // 날 칩이 가리키는 날
  const len = Math.round((endMs - startMs) / 60_000);
  const days = recordDays(today, weekStart);
  const overlap = (base?.overlapIds.length ?? 0) > 0;
  // 끝을 지금보다 뒤로 옮기면 서버가 미래 시각이라 거절하고 시트가 안 닫힌 채 '시계가 서버보다 앞서 있어요'만 떴다(11-02 도연 QA).
  // 저장 전에 막고 이유를 크게 — 2분 여유는 서버(FUTURE_SLACK)와 같게
  const [openedAt] = useState(() => Date.now()); // 시트를 연 시각 기준(렌더 중 Date.now() 금지). 열어 둔 사이 흐른 시간은 서버가 다시 거름
  const future = endMs > openedAt + 2 * 60_000;
  const until = Math.floor((openedAt - midnight(date)) / 60_000); // 칸은 지금까지만
  const setTimes = (s: number, e: number) => {
    setStartMs(s);
    setEndMs(e);
    setTouched(true);
  };
  // 날을 바꾸면 시각은 그대로 날만 옮긴다
  const moveTo = (d: string) => {
    const delta = midnight(d) - midnight(date);
    if (delta) setTimes(startMs + delta, endMs + delta);
  };

  const save = async () => {
    if (!base || !ch || busy) return;
    setBusy(true);
    setErr(null);
    // 시작은 길이가 보일 때만 보낸다 — 횟수 기록은 끝만 옮기고 길이는 서버가 그대로 둔다(횟수로 옮겨도 길이는 남김 — 다시 옮기면 필요해서)
    try {
      const out = await patchRecord(base.id, {
        baseRev: base.rev,
        ...(challengeId !== base.challengeId ? { challengeId } : {}),
        ...(touched ? { endedAt: new Date(endMs).toISOString() } : {}),
        ...(touched && showLength ? { startedAt: new Date(startMs).toISOString() } : {}),
        ...(isCount && qty !== base.qty ? { qty } : {}),
      });
      if (out.kind === 'queued') {
        onSaved(`${ch.name} 고쳤어요 · 연결되면 올릴게요`);
        return;
      }
      const res = out.result;
      const label = isCount ? `${res.record.qty}회` : minutesKo(res.record.minutes);
      const overlap = res.warnings.some((w) => w.code === 'OVERLAP');
      const late = res.warnings.some((w) => w.code === 'LATE_FOR_FINALIZED');
      onSaved(`${ch.name} ${label}로 고쳤어요${overlap ? ' · 겹치는 기록이 있어요' : ''}${late ? ' · 이미 확정된 기간이라 점수에는 안 들어가요' : ''}`);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'RECORD_CONFLICT') {
        // 서버본으로 바꿔 보여 주고, 다시 저장하면 그 rev 로 간다. 목록도 다시 불러오게
        const server = (e.details as { record?: RecordResult['record'] } | undefined)?.record;
        if (server) {
          const next = { ...base, ...server };
          setBase(next);
          setChallengeId(next.challengeId);
          setStartMs(Date.parse(next.startedAt));
          setEndMs(Date.parse(next.endedAt));
          setTouched(false);
          setQty(next.qty);
        }
        onConflict();
        setErr('다른 기기에서 먼저 고쳤어요 · 바뀐 내용을 보고 다시 저장해 주세요');
      } else
        setErr(
          e instanceof ApiError && e.code === 'FUTURE_TIME'
            ? '끝 시각은 지금보다 뒤로 옮길 수 없어요'
            : e instanceof ApiError
              ? e.message
              : '저장하지 못했어요',
        );
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!base || busy) return;
    setBusy(true);
    try {
      await deleteRecord(base.id);
      onSaved('기록을 지웠어요');
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '지우지 못했어요');
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={record !== null}
      onClose={onClose}
      title="기록 고치기"
      footer={
        <View style={styles.footer}>
          {confirmDel ? (
            <>
              <Button kind="text" onPress={() => setConfirmDel(false)} disabled={busy}>
                취소
              </Button>
              <Button onPress={() => void remove()} busy={busy} style={styles.grow}>
                정말 지우기
              </Button>
            </>
          ) : (
            <>
              <Button kind="text" onPress={() => setConfirmDel(true)} disabled={busy}>
                삭제
              </Button>
              <Button onPress={() => void save()} busy={busy} disabled={!ch || future || (showLength && len <= 0)} style={styles.grow}>
                저장
              </Button>
            </>
          )}
        </View>
      }
    >
      {/* 1 챌린지 바꾸기 */}
      <Section title="챌린지">
        <View style={styles.chips}>
          {challenges.map((x) => (
            <Chip key={x.id} label={x.name} on={challengeId === x.id} onPress={() => setChallengeId(x.id)} />
          ))}
        </View>
      </Section>

      {/* 2 날(옆으로 넘김 — 2주치라 줄을 쌓지 않게) · 시작–끝(또는 끝 시각 + 개수) */}
      <Section title={showLength ? '날' : '끝난 날'}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
          {days.map((d) => (
            <Chip key={d} label={dayLabel(d, today)} on={date === d} onPress={() => moveTo(d)} />
          ))}
        </ScrollView>
      </Section>
      {showLength ? (
        <TimeRangePick
          start={minOf(startMs, date)}
          end={minOf(startMs, date) + len}
          maxLen={24 * 60}
          until={until}
          keepEnd
          onChange={(s2, e2) => setTimes(midnight(date) + s2 * 60_000, midnight(date) + e2 * 60_000)}
        />
      ) : (
        <TimePick
          label="끝 시각"
          value={minOf(endMs, date)}
          until={Math.min(until, 24 * 60)}
          onChange={(v) => {
            const delta = midnight(date) + v * 60_000 - endMs;
            setTimes(startMs + delta, endMs + delta);
          }}
        />
      )}
      {future ? (
        <Text kind="xs" accessibilityLiveRegion="polite">
          끝 시각은 지금보다 뒤로 옮길 수 없어요
        </Text>
      ) : null}
      <View>
        {isCount ? (
          <Stepper label="개수" text={`${qty}회`} onDec={() => setQty((v) => Math.max(1, v - 1))} onInc={() => setQty((v) => Math.min(99, v + 1))} />
        ) : null}
      </View>
      {ch ? (
        <Text kind="xs" color="inkSub" num>
          {ch.period === 'week' ? '이번 주' : '이번 달'} {ch.name}에 {isCount ? `${qty}회` : minutesKo(len)} 더해져요
        </Text>
      ) : null}

      {/* 3 겹침 — 막지 않음 */}
      {overlap ? (
        <Text kind="xs" color="inkSub">
          같은 시간대에 다른 기록이 있어요 · 그대로 저장해도 돼요
        </Text>
      ) : null}
      {err ? (
        <Text kind="xs" accessibilityLiveRegion="polite">
          {err}
        </Text>
      ) : null}
    </Sheet>
  );
}

// 이름 왼쪽 · − 값 + 오른쪽 한 줄(타이머 24번도 같이 씀)
export function Stepper({ label, text, onDec, onInc }: { label: string; text: string; onDec: () => void; onInc: () => void }) {
  const c = usePalette();
  const btn = (sign: string, onPress: () => void, a11y: string) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} style={[styles.pm, { backgroundColor: c.soft }]}>
      <Text kind="strong" color="accent">
        {sign}
      </Text>
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      <Text kind="sub" color="inkSub" style={styles.grow}>
        {label}
      </Text>
      {btn('−', onDec, `${label} 줄이기`)}
      <Text kind="strong" num style={styles.value}>
        {text}
      </Text>
      {btn('+', onInc, `${label} 늘리기`)}
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', gap: space.s, alignItems: 'center' },
  grow: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  days: { flexDirection: 'row', gap: space.xs },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 48 },
  pm: { width: 44, height: 40, borderRadius: radius.s, alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 80, textAlign: 'center' },
});
