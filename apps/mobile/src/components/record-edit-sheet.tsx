// 10 기록 수정 시트 — "방금 끝" 추정이 틀렸을 때 홈을 벗어나지 않고 고친다(스토리보드 10번).
// 끝 시각 + 길이로 고친다(시작은 자동 — 이 앱의 피커는 ± 스테퍼뿐이고, 추정이 틀린 건 길이라서. 10-26 결정). 횟수는 개수.
// 겹치면 경고만, 삭제는 한 번 더 누르면. 저장은 PATCH 한 번, baseRev 가 어긋나면 서버본으로 바꾸고 알림.
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button, Chip, Pressable, Section, Sheet, Text, TimeStepper } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { deleteRecord, patchRecord, type RecordItem, type RecordResult, type TodayChallenge } from '@/lib/records';
import { minutesKo } from '@/lib/time';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

const DAY_MS = 86_400_000;
const KST = 9 * 3_600_000;

// 시각(ISO) → KST 날짜 'YYYY-MM-DD' 와 그날 안 분
function splitKst(iso: string): { date: string; min: number } {
  const t = new Date(iso).getTime() + KST;
  const d = new Date(t);
  return { date: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
function joinKst(date: string, min: number): string {
  return new Date(Date.parse(`${date}T00:00:00+09:00`) + min * 60_000).toISOString();
}
function dayLabel(date: string, today: string): string {
  const diff = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY_MS);
  if (diff === 0) return '오늘';
  if (diff === 1) return '어제';
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${['일', '월', '화', '수', '목', '금', '토'][d.getUTCDay()]}`;
}
function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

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
  const [base, setBase] = useState(record);
  const init = base ? splitKst(base.endedAt) : { date: today, min: 0 };
  const [challengeId, setChallengeId] = useState(base?.challengeId ?? '');
  const [date, setDate] = useState(init.date);
  const [endMin, setEndMin] = useState(init.min);
  const [minutes, setMinutes] = useState(base?.minutes ?? 0);
  const [qty, setQty] = useState(base?.qty ?? 1);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const ch = challenges.find((x) => x.id === challengeId) ?? null;
  const isCount = !!ch && (ch.measure !== 'time' || ch.isHabit);
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, -i)).filter((d) => d >= addDays(weekStart, -7));
  const overlap = (base?.overlapIds.length ?? 0) > 0;
  // 끝을 지금보다 뒤로 옮기면 서버가 미래 시각이라 거절하고 시트가 안 닫힌 채 '시계가 서버보다 앞서 있어요'만 떴다(11-02 도연 QA).
  // 저장 전에 막고 이유를 크게 — 2분 여유는 서버(FUTURE_SLACK)와 같게
  const [openedAt] = useState(() => Date.now()); // 시트를 연 시각 기준(렌더 중 Date.now() 금지). 열어 둔 사이 흐른 시간은 서버가 다시 거름
  const future = Date.parse(joinKst(date, endMin)) > openedAt + 2 * 60_000;

  const save = async () => {
    if (!base || !ch || busy) return;
    setBusy(true);
    setErr(null);
    const endMoved = date !== init.date || endMin !== init.min;
    // 길이는 길이 칸이 보이고 바꿨을 때만(횟수 챌린지로 옮겨도 원래 길이는 남긴다 — 다시 옮기면 필요해서)
    const showLength = !isCount || ch.measure === 'count_min';
    try {
      const out = await patchRecord(base.id, {
        baseRev: base.rev,
        ...(challengeId !== base.challengeId ? { challengeId } : {}),
        ...(endMoved ? { endedAt: joinKst(date, endMin) } : {}),
        ...(showLength && minutes !== base.minutes ? { minutes } : {}),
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
          const sp = splitKst(next.endedAt);
          setBase(next);
          setChallengeId(next.challengeId);
          setDate(sp.date);
          setEndMin(sp.min);
          setMinutes(next.minutes);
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
              <Button onPress={() => void save()} busy={busy} disabled={!ch || future || (!isCount && minutes === 0 && !ch.isHabit)} style={styles.grow}>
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

      {/* 2 끝난 날(옆으로 넘김 — 2주치라 줄을 쌓지 않게)·시각 + 길이(또는 개수) */}
      <Section title="끝난 날">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
          {days.map((d) => (
            <Chip key={d} label={dayLabel(d, today)} on={date === d} onPress={() => setDate(d)} />
          ))}
        </ScrollView>
      </Section>
      <TimeStepper label="끝 시각" value={endMin} onChange={setEndMin} minuteStep={5} />
      {future ? (
        <Text kind="xs" accessibilityLiveRegion="polite">
          끝 시각은 지금보다 뒤로 옮길 수 없어요
        </Text>
      ) : null}
      <View>
        {isCount ? (
          <Stepper label="개수" text={`${qty}회`} onDec={() => setQty((v) => Math.max(1, v - 1))} onInc={() => setQty((v) => Math.min(99, v + 1))} />
        ) : null}
        {!isCount || ch?.measure === 'count_min' ? (
          <Stepper label="길이" text={minutesKo(minutes)} onDec={() => setMinutes((v) => Math.max(0, v - 5))} onInc={() => setMinutes((v) => Math.min(1440, v + 5))} />
        ) : null}
      </View>
      {ch ? (
        <Text kind="xs" color="inkSub" num>
          {ch.period === 'week' ? '이번 주' : '이번 달'} {ch.name}에 {isCount ? `${qty}회` : minutesKo(minutes)} 더해져요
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
