// 24 타이머 켜둔 채 자정 넘김 — 6시간 넘게 켜진 타이머를 끌 때(또는 앱을 열었을 때) 9번 위에 뜬다(스토리보드 24번).
// 시작은 타이머 그대로, 길이는 "방금 끝"과 같은 추정으로 미리 채워 한 번 누르면 끝. 서버가 혼자 끄지는 않는다.
// 2·4시간 알림 "알림 2번 보냈어요"는 ③ 알림에서.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Stepper } from '@/components/record-edit-sheet';
import { Button, Sheet, Text } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { deleteRecord, stopTimer, type Timer } from '@/lib/records';
import { MAX_MINUTES, staleMinutes, staleText, tooOldToSave } from '@/lib/timer';
import { clockKo, minutesKo } from '@/lib/time';
import { space } from '@/lib/theme';

const KST = 9 * 3_600_000;
const kstDate = (ms: number) => new Date(ms + KST).toISOString().slice(0, 10);

function dayWord(startMs: number, today: string): string {
  const diff = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${kstDate(startMs)}T00:00:00Z`)) / 86_400_000,
  );
  if (diff === 0) return '오늘';
  if (diff === 1) return '어제';
  const d = new Date(startMs + KST);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

export function TimerStaleSheet({
  timer,
  elapsed,
  today,
  weekStart,
  onClose,
  onDone,
}: {
  timer: Timer;
  elapsed: number; // 열 때의 경과(ms, 서버 시각 기준)
  today: string; // KST 오늘
  weekStart: string; // 이번 주 월요일(KST) — 지난 주보다 옛날이면 저장 못 함
  onClose: () => void;
  onDone: (text: string, recordId: string | null) => void;
}) {
  const cap = Math.min(Math.floor(elapsed / 60_000), MAX_MINUTES);
  const [minutes, setMinutes] = useState(() => staleMinutes(timer.estimateMinutes, elapsed));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const startMs = Date.parse(timer.startedAt);
  const endIso = new Date(startMs + minutes * 60_000).toISOString();
  const tooOld = tooOldToSave(timer.startedAt, weekStart);
  const crossesMidnight = kstDate(startMs) !== kstDate(startMs + minutes * 60_000);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const out = await stopTimer(timer.id, endIso);
      if (out.kind === 'queued') {
        onDone(`${timer.challengeName} ${minutesKo(minutes)} 저장했어요 · 연결되면 올릴게요`, null);
        return;
      }
      const res = out.result;
      if (res.duplicate) onDone('다른 기기에서 이미 껐어요', null);
      else {
        const late = res.warnings.some((w) => w.code === 'LATE_FOR_FINALIZED');
        onDone(
          `${timer.challengeName} ${minutesKo(res.record.minutes)} 기록했어요${late ? ' · 이미 확정된 기간이라 점수에는 안 들어가요' : ''}`,
          res.record.id,
        );
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NOT_FOUND') onDone('이미 지운 타이머예요', null);
      else {
        setErr(e instanceof ApiError ? e.message : '저장하지 못했어요');
        setBusy(false);
      }
    }
  };
  const skip = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await deleteRecord(timer.id);
      onDone('타이머를 지웠어요', null);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '지우지 못했어요');
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={`${timer.challengeName} 타이머가 ${dayWord(startMs, today)} ${clockKo(timer.startedAt)}부터 켜져 있어요`}
      footer={
        <View style={styles.footer}>
          {tooOld ? (
            <Button onPress={() => void skip()} busy={busy} style={styles.grow}>
              지우기
            </Button>
          ) : (
            <>
              <Button kind="text" onPress={() => void skip()} disabled={busy}>
                안 했어요
              </Button>
              <Button onPress={() => void save()} busy={busy} style={styles.grow}>
                이렇게 저장
              </Button>
            </>
          )}
        </View>
      }
    >
      <Text kind="xs" color="inkSub" num>
        {staleText(elapsed)}
      </Text>
      {tooOld ? (
        <Text kind="strong">너무 오래돼서 기록할 수 없어요 · 지난주까지만 돼요</Text>
      ) : (
        <View>
          <View style={styles.line}>
            <Text kind="sub" color="inkSub" style={styles.grow}>
              실제로 한 시간
            </Text>
            <Text kind="strong" num>
              {clockKo(timer.startedAt)} → {clockKo(endIso)}
            </Text>
          </View>
          <Stepper
            label="길이"
            text={minutesKo(minutes)}
            onDec={() => setMinutes((v) => Math.max(0, v - 5))}
            onInc={() => setMinutes((v) => Math.min(cap, v + 5))}
          />
          <Text kind="xs" color="inkSub">
            {crossesMidnight ? '자정 넘긴 시간은 두 날로 나눠 들어가요' : '최근 기록에 맞춰뒀어요'}
          </Text>
        </View>
      )}
      {err ? (
        <Text kind="xs" accessibilityLiveRegion="polite">
          {err}
        </Text>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', gap: space.s, alignItems: 'center' },
  grow: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 36 },
});
