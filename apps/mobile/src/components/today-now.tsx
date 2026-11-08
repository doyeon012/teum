// 홈 맨 위 '지금' 카드(#139, 11-08 도연 "홈이 어지러워"): 홈이 답할 질문은 "지금 뭐 하면 되지?" 하나.
// 제목 한 줄(지금은 틈이에요 / 다음 틈 18:00 / 오늘 틈은 끝났어요) + 오늘 틈 큰 숫자 + 오늘 채운 만큼 바 하나.
// 구간 목록·띠는 이번 주 탭(요일 칸)으로. 지금 시각은 서버 시각 기준(타이머와 같은 차이), 1분마다 다시.
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card, ProgressBar, Text } from '@/components/ui';
import { minutesKo } from '@/lib/time';
import { gapState, hhmm, kstNowMin, kstToday } from '@/lib/today-gaps';
import { space } from '@/lib/theme';

type Piece = { startMin: number; endMin: number; bundle: string; filledMinutes: number };

export function TodayNow({
  pieces,
  date,
  offsetMs,
  todayGapMinutes,
  hint,
}: {
  pieces: Piece[];
  date: string;
  offsetMs: number;
  todayGapMinutes: number;
  hint?: string | null; // '언제'가 걸린 챌린지 제안 한 줄(서버)
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const nowMin = kstNowMin(now, offsetMs);
  const stale = kstToday(now, offsetMs) !== date;
  const cur = stale ? undefined : pieces.find((p) => gapState(p, nowMin) === 'now');
  const next = stale ? undefined : pieces.find((p) => gapState(p, nowMin) === 'later');
  const filled = pieces.reduce((s, p) => s + p.filledMinutes, 0);

  const head = stale
    ? '날짜가 바뀌었어요'
    : cur
      ? '지금은 틈이에요'
      : next
        ? `다음 틈 ${hhmm(next.startMin)}`
        : todayGapMinutes > 0
          ? '오늘 틈은 끝났어요'
          : '오늘은 비는 시간이 없어요';
  const line = cur
    ? `${hhmm(cur.startMin)}–${hhmm(cur.endMin)} · ${minutesKo(cur.endMin - nowMin)} 남음`
    : next
      ? `${hhmm(next.startMin)}–${hhmm(next.endMin)} · ${minutesKo(next.endMin - next.startMin)}`
      : null;

  return (
    <Card>
      <Text kind="title2" accessibilityRole="header">
        {head}
      </Text>
      {line ? (
        <Text kind="sub" color="inkSub" num>
          {line}
        </Text>
      ) : null}
      <View style={styles.big}>
        <Text kind="sub" color="inkSub">
          오늘 틈
        </Text>
        <Text kind="hero" num>
          {minutesKo(todayGapMinutes)}
        </Text>
      </View>
      {todayGapMinutes > 0 ? (
        <View style={styles.bar} accessible accessibilityLabel={`오늘 ${minutesKo(filled)} 채움`}>
          <ProgressBar ratio={filled / todayGapMinutes} />
          <Text kind="xs" color="inkSub" num>
            {filled > 0 ? `${minutesKo(filled)} 채웠어요` : '아직 안 채웠어요'}
          </Text>
        </View>
      ) : null}
      {hint ? (
        <Text kind="sub" color="teum">
          {hint}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  big: { marginTop: space.m, gap: 0 },
  bar: { gap: space.xs },
});
