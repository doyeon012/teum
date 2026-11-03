// 이번 주 쉬어가기(#34) — 6번 '이번 주는 쉬어갈래요'(확인 한 번)와 9번 '이번 주는 쉬어가요 · 다시 시작' 한 줄.
// 저장은 서버 user_weeks.is_rest 한 곳(PUT /weeks/current/rest). 숫자 규칙(주 챌린지 보류 · 달 챌린지 목표 줄임 · 연속 멈춤)은 서버가 계산.
// 오프라인이면 큐에 안 쌓는다(기록만 오프라인 — CLAUDE.md). 실패하면 한 줄로 알림.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { ApiError, putWeekRest } from '@/lib/api';
import { space } from '@/lib/theme';

function useRest(onChanged: () => void) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = async (on: boolean) => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      await putWeekRest('current', on);
      onChanged();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '연결되면 바꿀 수 있어요'); // fetch 자체 실패 = 오프라인
    } finally {
      setBusy(false);
    }
  };
  return { busy, err, set };
}

// 6번 아래 버튼(쉬는 중이 아닐 때). 누르면 확인 한 줄 → 쉬어가기
export function RestToggle({ onChanged }: { onChanged: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const { busy, err, set } = useRest(() => {
    setConfirm(false);
    onChanged();
  });
  return (
    <View style={styles.box}>
      {!confirm ? (
        <Button kind="text" onPress={() => setConfirm(true)}>
          이번 주는 쉬어갈래요
        </Button>
      ) : (
        <View style={styles.confirm}>
          <Text kind="sub">
            이번 주 챌린지를 쉬어요. 연속은 끊기지 않고 멈추고, 그룹 평균에서도 빠져요. 이번 달 챌린지는 쉬는 주만큼 목표가 줄어요. 기록은 그래도 할 수 있고, 다음 주엔 자동으로 돌아와요
          </Text>
          <View style={styles.rowEnd}>
            <Button kind="text" onPress={() => setConfirm(false)} disabled={busy}>
              취소
            </Button>
            <Button kind="secondary" onPress={() => void set(true)} busy={busy}>
              쉬어가기
            </Button>
          </View>
        </View>
      )}
      {err ? (
        <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
          {err}
        </Text>
      ) : null}
    </View>
  );
}

// 9번 진행 카드 자리 · 6번 위 — '이번 주는 쉬어가요 · 다시 시작'
export function RestBanner({ onChanged }: { onChanged: () => void }) {
  const { busy, err, set } = useRest(onChanged);
  return <RestLine busy={busy} err={err} onRestart={() => void set(false)} />;
}

function RestLine({ busy, err, onRestart }: { busy: boolean; err: string | null; onRestart: () => void }) {
  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <Text kind="strong" style={styles.grow}>
          이번 주는 쉬어가요
        </Text>
        <Button kind="text" onPress={onRestart} busy={busy}>
          다시 시작
        </Button>
      </View>
      {err ? (
        <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
          {err}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.xs },
  confirm: { gap: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.s },
  grow: { flex: 1 },
});
