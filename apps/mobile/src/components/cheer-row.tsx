// 응원 이모지 4개(#40) — 그룹 챌린지 멤버 줄은 memberId, 순위 줄은 사람에게 toUserId(#124). league · group-section 이 같이 쓴다.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable, Text } from '@/components/ui';
import { ApiError, CHEER_EMOJIS, type CheerEmoji, sendCheer, sendPersonCheer } from '@/lib/api';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 멤버 한 사람에게 이모지 4개. 오늘 보낸 건 눌린 채(서버 cheeredToday + 이번에 누른 것) — 하루 한 번이라 다시 눌러도 안 감
// 응원 이모지 4개(#40). 그룹 카드 멤버 줄은 memberId, 순위(30번)는 사람에게 toUserId(#124)
export function CheerRow({
  memberId,
  toUserId,
  nickname,
  sentToday,
}: {
  memberId?: string;
  toUserId?: string;
  nickname: string;
  sentToday: string[];
}) {
  const c = usePalette();
  const [sent, setSent] = useState<Set<string>>(() => new Set(sentToday));
  const [err, setErr] = useState<string | null>(null);
  const send = async (e: CheerEmoji) => {
    if (sent.has(e)) return;
    setSent((s) => new Set(s).add(e)); // 바로 눌린 채로 — 실패하면 되돌림
    setErr(null);
    try {
      if (memberId) await sendCheer(memberId, e);
      else if (toUserId) await sendPersonCheer(toUserId, e);
    } catch (x) {
      setSent((s) => {
        const n = new Set(s);
        n.delete(e);
        return n;
      });
      setErr(x instanceof ApiError ? x.message : '오프라인');
    }
  };
  return (
    <View style={styles.cheerRow}>
      {CHEER_EMOJIS.map((e) => {
        const on = sent.has(e);
        return (
          <Pressable
            key={e}
            onPress={() => void send(e)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${nickname}에게 ${e} 응원${on ? ', 오늘 보냄' : ''}`}
            style={[
              styles.cheerBtn,
              { borderColor: on ? c.accent : c.line, backgroundColor: on ? c.soft : 'transparent' },
            ]}
          >
            <Text kind="xs">{e}</Text>
          </Pressable>
        );
      })}
      {err ? (
        <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
          {err}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cheerRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexWrap: 'wrap' }, // 320 폭에서 4개가 한 줄에
  cheerBtn: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    minWidth: 40,
    minHeight: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
