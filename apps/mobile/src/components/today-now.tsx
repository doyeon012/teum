// 홈 맨 위 '지금 틈' 카드(#147, 시안 v2) — 홈이 답할 질문 "지금 뭐 하면 되지?" 의 주인공.
// 링(오늘 채운 비율) + '지금 틈 · 19:30 – 22:00' + 큰 숫자(지금이면 남은 시간, 다음이면 그 조각 길이) + '오늘 X 채움 · 틈 Y' + 오늘 틈 조각 막대.
// (11-12 도연 시안 A) 시각은 윗줄에 한 번, 큰 숫자는 길이만. '비어요 · 틈 안에서'는 뺌.
// (11-16 검수) 막대가 이 앱만의 그림이라 두껍게(16) — 조각마다 채운 만큼 초록이 차오른다. 지금 조각은 옅은 초록 바탕.
// 조각 막대: 시계 축에 놓으면 틈 아닌 시간이 빈칸으로 끼어 헷갈려서, 틈 조각만 길이대로 이어 붙인다(지난 회색 · 지금 강조색 · 남은 연회색).
// 지금 시각은 서버 시각 기준(타이머와 같은 차이), 1분마다 다시.
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Card, Hero, Text } from '@/components/ui';
import { spanShort } from '@/lib/home-picks';
import { useFillMotion } from '@/lib/motion';
import { minutesKo } from '@/lib/time';
import { gapState, hhmm, kstNowMin, kstToday } from '@/lib/today-gaps';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

type Piece = { startMin: number; endMin: number; bundle: string; filledMinutes: number };

// 지금 든 조각(없으면 null)과 지금 시각 — 홈 목록의 '지금' 태그도 같은 값을 쓴다
export function useNowPiece(pieces: Piece[], date: string, offsetMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const nowMin = kstNowMin(now, offsetMs);
  const stale = kstToday(now, offsetMs) !== date;
  const cur = stale ? undefined : pieces.find((p) => gapState(p, nowMin) === 'now');
  const next = stale ? undefined : pieces.find((p) => gapState(p, nowMin) === 'later');
  return { nowMin, stale, cur, next };
}

export function TodayNow({
  pieces,
  todayGapMinutes,
  now,
  pulseKey,
  doneName,
}: {
  pieces: Piece[];
  todayGapMinutes: number;
  now: ReturnType<typeof useNowPiece>;
  pulseKey?: number; // 챌린지 목표를 채운 순간 링이 한 번 튐(11-12 손맛)
  doneName?: string | null; // 방금 목표를 채운 챌린지 — 윗줄이 잠깐 'OO 목표 완료'(11-16)
}) {
  const c = usePalette();
  const fill = useFillMotion();
  const { nowMin, stale, cur, next } = now;
  const filled = pieces.reduce((s, p) => s + p.filledMinutes, 0);

  const cap = doneName
    ? `${doneName} 목표 완료`
    : stale
    ? '날짜 바뀜'
    : cur
      ? `지금 틈 · ${hhmm(cur.startMin)} – ${hhmm(cur.endMin)}`
      : next
        ? `다음 틈 · ${hhmm(next.startMin)} – ${hhmm(next.endMin)}`
        : todayGapMinutes > 0
          ? '오늘 틈 끝'
          : '오늘 틈 없음';
  const big = stale
    ? null
    : cur
      ? { n: minutesKo(cur.endMin - nowMin), tail: ' 남음' }
      : next
        ? { n: minutesKo(next.endMin - next.startMin), tail: '' }
        : todayGapMinutes > 0
          ? { n: minutesKo(filled), tail: ' 채움' }
          : null;
  const ended = !stale && !cur && !next && todayGapMinutes > 0; // 큰 숫자가 이미 '채웠어요'라 아래 줄은 전체만
  const ratio = todayGapMinutes > 0 ? Math.min(1, filled / todayGapMinutes) : 0;

  return (
    <Card style={styles.card}>
      <Hero
        pulseKey={pulseKey}
        ratio={ratio}
        cap={cap}
        big={big?.n}
        tail={big?.tail}
      />
      {/* (11-16 도연 '세 줄이 번잡 · 08–12 가 무슨 시간?') 머리는 두 줄만, 숫자는 띠 위 한 줄로 — 띠가 '오늘 틈'임을 이름으로 */}
      {pieces.length > 0 && !stale ? (
        <View style={styles.segHead}>
          <Text kind="xs" style={styles.b}>
            오늘 틈
          </Text>
          <Text kind="xs" color="inkSub" num>
            {ended ? minutesKo(todayGapMinutes) : `${minutesKo(filled)} 채움 / ${minutesKo(todayGapMinutes)}`}
          </Text>
        </View>
      ) : null}
      {pieces.length > 0 && !stale ? (
        <View
          style={styles.seg}
          accessible
          accessibilityLabel={`오늘 틈 조각 ${pieces.map((p) => `${hhmm(p.startMin)}부터 ${hhmm(p.endMin)}까지`).join(', ')}`}
        >
          {pieces.map((p) => {
            const st = gapState(p, nowMin);
            return (
              <View key={p.startMin} style={[styles.hs, { flex: p.endMin - p.startMin }]}>
                <View
                  style={[
                    styles.hb,
                    { backgroundColor: st === 'now' ? `${c.teum}33` : st === 'past' ? c.line : c.soft },
                  ]}
                >
                  <Animated.View
                    style={[
                      styles.hf,
                      {
                        width: `${Math.min(1, p.filledMinutes / (p.endMin - p.startMin)) * 100}%`,
                        backgroundColor: c.teum,
                      },
                      fill,
                    ]}
                  />
                </View>
                <Text
                  kind="xs"
                  color={st === 'now' ? 'teum' : 'inkSub'}
                  numberOfLines={1}
                  num
                  style={[st === 'now' && styles.b, st === 'past' && styles.past]}
                >
                  {st === 'now' ? '지금 ' : ''}
                  {spanShort(p.startMin, p.endMin)}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.l, paddingTop: 18, paddingBottom: 16, paddingHorizontal: 18 },
  b: { fontWeight: '700' },
  past: { opacity: 0.6 },
  segHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: -space.s },
  seg: { flexDirection: 'row', gap: space.xs },
  hs: { minWidth: 0, gap: 6 },
  hb: { height: 16, borderRadius: 8, overflow: 'hidden' },
  hf: { height: '100%', borderRadius: 8 },
});
