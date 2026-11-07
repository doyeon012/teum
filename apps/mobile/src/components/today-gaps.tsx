// 9번 오늘 — 오늘 비는 구간(#96, 11-02 도연 QA "오늘의 시간표가 있어야 하는 거 아냐?").
// (11-07 #131) 줄마다 세로로 쌓던 것을 한 줄 띠로: 첫 구간 시작 ~ 마지막 구간 끝을 가로로 펴고 구간을 칠한다(지난 것 흐리게, 지금 진하게, 세로 선 = 지금).
// 띠 아래 한 줄에 "08–12 · 18–19 · 지금 19:30–22". 채운 분은 읽는 글(접근성)과 지금 구간 옆에만. 지금 시각은 서버 시각 기준(타이머와 같은 차이).
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { minutesKo } from '@/lib/time';
import { bundleKo, gapState, hhmm, kstNowMin, kstToday } from '@/lib/today-gaps';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

type Piece = { startMin: number; endMin: number; bundle: string; filledMinutes: number };

// 07:00 → "07", 19:30 → "19:30" (띠 아래 짧게)
function short(min: number): string {
  const s = hhmm(min);
  return s.endsWith(':00') ? s.slice(0, 2) : s;
}

export function TodayGaps({ pieces, date, offsetMs }: { pieces: Piece[]; date: string; offsetMs: number }) {
  const c = usePalette();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000); // 1분마다 '지금' 다시
    return () => clearInterval(id);
  }, []);
  const nowMin = kstNowMin(now, offsetMs);
  const stale = kstToday(now, offsetMs) !== date; // 자정을 넘겼거나 어제 캐시

  if (stale || pieces.length === 0) {
    return (
      <Text kind="xs" color="inkSub">
        {stale ? '날짜가 바뀌었어요 · 화면을 다시 열면 오늘 구간이 나와요' : '오늘은 비는 시간이 없어요'}
      </Text>
    );
  }
  // 띠 범위: 첫 구간 시작 시 ~ 마지막 구간 끝 시(정시로 넓혀서)
  const from = Math.floor(Math.min(...pieces.map((p) => p.startMin)) / 60) * 60;
  const to = Math.ceil(Math.max(...pieces.map((p) => p.endMin)) / 60) * 60;
  const span = Math.max(to - from, 60);
  const pct = (m: number) => `${((m - from) / span) * 100}%` as const;
  const nowIn = nowMin >= from && nowMin <= to;
  const cur = pieces.find((p) => gapState(p, nowMin) === 'now');

  return (
    <View style={styles.wrap}>
      <Text kind="sub" color="inkSub">
        오늘 비는 시간
      </Text>
      <View style={[styles.bar, { backgroundColor: c.track }]} accessible={false} importantForAccessibility="no-hide-descendants">
        {pieces.map((p) => {
          const state = gapState(p, nowMin);
          return (
            <View
              key={p.startMin}
              style={[
                styles.seg,
                {
                  left: pct(p.startMin),
                  width: `${((p.endMin - p.startMin) / span) * 100}%`,
                  backgroundColor: c.teum,
                  opacity: state === 'past' ? 0.3 : state === 'now' ? 1 : 0.6,
                },
              ]}
            />
          );
        })}
        {nowIn ? <View style={[styles.now, { left: pct(nowMin), backgroundColor: c.ink }]} /> : null}
      </View>
      <View style={styles.ends} accessible={false} importantForAccessibility="no-hide-descendants">
        <Text kind="xs" color="inkSub" num>
          {short(from)}
        </Text>
        <Text kind="xs" color="inkSub" num>
          {short(to === 1440 ? 1440 : to)}
        </Text>
      </View>
      <View style={styles.list}>
        {pieces.map((p, i) => {
          const state = gapState(p, nowMin);
          const label = bundleKo(p.bundle);
          return (
            <Text
              key={p.startMin}
              kind="sub"
              color={state === 'now' ? 'accent' : state === 'past' ? 'inkSub' : 'ink'}
              num
              accessibilityLabel={`${hhmm(p.startMin)}부터 ${hhmm(p.endMin)}까지 ${label} ${state === 'now' ? '지금' : state === 'past' ? '지남' : ''}${p.filledMinutes > 0 ? ` ${minutesKo(p.filledMinutes)} 채움` : ''}`}
              style={state === 'past' ? styles.past : undefined}
            >
              {state === 'now' ? '지금 ' : ''}
              {short(p.startMin)}–{short(p.endMin)}
              {i < pieces.length - 1 ? '  ' : ''}
            </Text>
          );
        })}
        {cur && cur.filledMinutes > 0 ? (
          <Text kind="xs" color="ok" num>
            {minutesKo(cur.filledMinutes)} 채움
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  bar: { height: 12, borderRadius: radius.pill, overflow: 'hidden', position: 'relative' },
  seg: { position: 'absolute', top: 0, bottom: 0, borderRadius: radius.pill },
  now: { position: 'absolute', top: 0, bottom: 0, width: 2, marginLeft: -1 },
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
  list: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: space.xs },
  past: { opacity: 0.6 },
});
