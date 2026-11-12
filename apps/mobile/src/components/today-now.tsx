// 홈 맨 위 '지금 틈' 카드(#147, 시안 v2) — 홈이 답할 질문 "지금 뭐 하면 되지?" 의 주인공.
// 링(오늘 채운 비율) + '지금 틈 · 19:30 – 22:00' + 큰 숫자(지금이면 남은 시간, 다음이면 그 조각 길이) + '오늘 X 채움 · 틈 Y' + 오늘 틈 조각 막대.
// (11-12 도연 시안 A) 시각은 윗줄에 한 번, 큰 숫자는 길이만. '비어요 · 틈 안에서'는 뺌.
// 조각 막대: 시계 축에 놓으면 틈 아닌 시간이 빈칸으로 끼어 헷갈려서, 틈 조각만 길이대로 이어 붙인다(지난 회색 · 지금 강조색 · 남은 연회색).
// 지금 시각은 서버 시각 기준(타이머와 같은 차이), 1분마다 다시.
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Card, Text } from '@/components/ui';
import { spanShort } from '@/lib/home-picks';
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
}: {
  pieces: Piece[];
  todayGapMinutes: number;
  now: ReturnType<typeof useNowPiece>;
}) {
  const c = usePalette();
  const { nowMin, stale, cur, next } = now;
  const filled = pieces.reduce((s, p) => s + p.filledMinutes, 0);

  const cap = stale
    ? '날짜가 바뀌었어요'
    : cur
      ? `지금 틈 · ${hhmm(cur.startMin)} – ${hhmm(cur.endMin)}`
      : next
        ? `다음 틈 · ${hhmm(next.startMin)} – ${hhmm(next.endMin)}`
        : todayGapMinutes > 0
          ? '오늘 틈은 끝났어요'
          : '오늘은 비는 시간이 없어요';
  const big = stale
    ? null
    : cur
      ? { n: minutesKo(cur.endMin - nowMin), tail: ' 남음' }
      : next
        ? { n: minutesKo(next.endMin - next.startMin), tail: '' }
        : todayGapMinutes > 0
          ? { n: minutesKo(filled), tail: ' 채웠어요' }
          : null;
  const ended = !stale && !cur && !next && todayGapMinutes > 0; // 큰 숫자가 이미 '채웠어요'라 아래 줄은 전체만
  const ratio = todayGapMinutes > 0 ? Math.min(1, filled / todayGapMinutes) : 0;

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <Ring ratio={ratio} track={c.soft} fill={c.teum} />
        <View style={styles.text}>
          <Text kind="sub" color="teum" style={styles.cap} accessibilityRole="header">
            {cap}
          </Text>
          {big ? (
            <Text kind="display" num>
              {big.n}
              <Text kind="row" color="inkSub">
                {big.tail}
              </Text>
            </Text>
          ) : null}
          {todayGapMinutes > 0 && ended ? (
            <Text kind="sub" color="inkSub" num>
              {`오늘 틈 ${minutesKo(todayGapMinutes)} 중`}
            </Text>
          ) : todayGapMinutes > 0 ? (
            <Text kind="sub" color="inkSub" num>
              오늘{' '}
              <Text kind="sub" style={styles.b} num>
                {minutesKo(filled)}
              </Text>
              {` 채움 · 틈 ${minutesKo(todayGapMinutes)}`}
            </Text>
          ) : null}
        </View>
      </View>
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
                  style={[styles.hb, { backgroundColor: st === 'now' ? c.teum : st === 'past' ? c.line : c.soft }]}
                />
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

// 오늘 채운 비율 링(72, 굵기 7) — react-native-svg
function Ring({ ratio, track, fill }: { ratio: number; track: string; fill: string }) {
  const r = 23;
  const len = 2 * Math.PI * r;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}
    >
      <Svg width={72} height={72} viewBox="0 0 56 56">
        <Circle cx={28} cy={28} r={r} fill="none" stroke={track} strokeWidth={7} />
        {ratio > 0 ? (
          <Circle
            cx={28}
            cy={28}
            r={r}
            fill="none"
            stroke={fill}
            strokeWidth={7}
            strokeLinecap="round"
            strokeDasharray={`${len} ${len}`}
            strokeDashoffset={len * (1 - ratio)}
            transform="rotate(-90 28 28)"
          />
        ) : null}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.l, paddingTop: 18, paddingBottom: 16, paddingHorizontal: 18 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.l },
  text: { flex: 1, minWidth: 0, gap: 2 },
  cap: { fontWeight: '600' },
  b: { fontWeight: '700' },
  past: { opacity: 0.6 },
  seg: { flexDirection: 'row', gap: space.xs },
  hs: { minWidth: 0, gap: 6 },
  hb: { height: 10, borderRadius: 5 },
});
