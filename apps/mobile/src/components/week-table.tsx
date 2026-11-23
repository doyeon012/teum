// 시간표 탭의 한 주 그리드(11-18 시안 — 에브리타임처럼 이번 주 · 오늘 시간표가 메인).
// 요일 7칸 × 시각(8~24시). 내 일정(근무 · 수업 · 이번 주만 다른 일정)은 회색 칸 + 이름, 틈은 연한 포인트색 칸(테두리 없음 — 11-18 도연 '겉에 초록 이상해'),
// 채운 만큼 위에서부터 진한 포인트색.
// 오늘 요일 머리는 글자색 바탕, 오늘 칸에 지금 시각 선. 색은 배경 · 글자 · 포인트 셋(11-12).
// 한 시간 높이(hourH)는 화면이 정한다 — 스크롤 없이 한 화면에 들어오게(11-18 도연 '스크롤은 최대한 없게').
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { minutesKo } from '@/lib/time';
import { DAY_NAMES } from '@/lib/timetable-draft';
import { type TableBlock, tableHours } from '@/lib/week-view';
import { usePalette } from '@/lib/use-palette';

export type TablePiece = { weekday: number; startMin: number; endMin: number; filledMinutes: number };

// 연한 포인트색 — 틈 색을 사용자가 바꿔도(설정 › 화면) 같은 비율로
const tint = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}38` : hex);

const AXIS = 22; // 왼쪽 시각 글자 칸
const COL_GAP = 4;

// 채운 분 짧게 — 칸 안 글자(좁아서): 90 → '1.5h' 대신 '1시간 30분'은 안 들어가 '1h30'
function short(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h === 0) return `${m}분`;
  return m === 0 ? `${h}시간` : `${h}h${m}`;
}

export function WeekTable({
  blocks,
  pieces,
  dates,
  todayIdx,
  nowMin,
  hourH,
}: {
  blocks: TableBlock[];
  pieces: TablePiece[];
  dates: number[];
  todayIdx: number | null;
  nowMin: number | null;
  hourH: number;
}) {
  const c = usePalette();
  const { from, to } = tableHours([...blocks, ...pieces]);
  const H = (to - from) * hourH;
  const y = (m: number) => ((Math.min(Math.max(m, from * 60), to * 60) - from * 60) / 60) * hourH;
  const ticks: number[] = [];
  for (let h = from + (from % 2); h <= to; h += 2) ticks.push(h);
  const filledOf = (d: number) => pieces.filter((p) => p.weekday === d).reduce((a, p) => a + p.filledMinutes, 0);

  return (
    <View
      accessible
      accessibilityLabel={DAY_NAMES.map((d, i) => {
        const f = filledOf(i);
        return `${d}요일 ${f ? `${minutesKo(f)} 채움` : '기록 없음'}`;
      }).join(', ')}
    >
      {/* 요일 머리: 요일 + 날짜, 오늘은 글자색 바탕 */}
      <View style={styles.head}>
        <View style={{ width: AXIS }} />
        {DAY_NAMES.map((d, i) => {
          const today = i === todayIdx;
          return (
            <View key={d} style={styles.col}>
              <View style={[styles.dayBox, today && { backgroundColor: c.ink }]}>
                <Text kind="xs" color={today ? 'onAccent' : 'inkSub'} style={styles.bold}>
                  {d}
                </Text>
                <Text kind="xs" num color={today ? 'onAccent' : 'inkSub'}>
                  {dates[i]}
                </Text>
              </View>
            </View>
          );
        })}
      </View>

      <View style={[styles.body, { height: H }]}>
        {/* 시각 눈금(2시간마다) + 가는 가로선 */}
        <View style={{ width: AXIS }}>
          {ticks.map((h) => (
            <Text key={h} kind="xs" color="inkSub" num style={[styles.tick, { top: Math.max(0, y(h * 60) - 7) }]}>
              {h}
            </Text>
          ))}
        </View>
        {DAY_NAMES.map((d, i) => (
          <View key={d} style={styles.lane}>
            {ticks.map((h) => (
              <View key={h} style={[styles.line, { top: y(h * 60), backgroundColor: c.line }]} />
            ))}
            {blocks
              .filter((b) => b.weekday === i && b.endMin > from * 60 && b.startMin < to * 60)
              .map((b) => {
                const top = y(b.startMin);
                const h = Math.max(4, y(b.endMin) - top);
                return (
                  <View
                    key={`b${b.startMin}${b.label}`}
                    style={[styles.cell, { top, height: h - 1, backgroundColor: c.soft }]}
                  >
                    {h >= 18 ? (
                      <Text
                        kind="xs"
                        color="inkSub"
                        numberOfLines={Math.max(1, Math.floor(h / 15))}
                        style={styles.label}
                      >
                        {b.label}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            {pieces
              .filter((p) => p.weekday === i)
              .map((p) => {
                const len = Math.max(1, p.endMin - p.startMin);
                const top = y(p.startMin);
                const h = Math.max(4, y(p.endMin) - top);
                const ratio = Math.min(1, p.filledMinutes / len);
                return (
                  <View
                    key={`p${p.startMin}`}
                    style={[styles.cell, { top, height: h - 1, backgroundColor: tint(c.teum) }]}
                  >
                    {ratio > 0 ? (
                      <View style={[styles.fill, { height: `${ratio * 100}%`, backgroundColor: c.teum }]}>
                        {h * ratio >= 18 ? (
                          <Text kind="xs" num color="onAccent" style={[styles.label, styles.bold]} numberOfLines={1}>
                            {short(p.filledMinutes)}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            {i === todayIdx && nowMin !== null && nowMin > from * 60 && nowMin < to * 60 ? (
              <View style={[styles.now, { top: y(nowMin), backgroundColor: c.ink }]} />
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', paddingBottom: 8, gap: COL_GAP },
  col: { flex: 1, alignItems: 'center', minWidth: 0 },
  dayBox: { alignItems: 'center', borderRadius: 8, paddingVertical: 2, width: '100%', maxWidth: 38 },
  body: { flexDirection: 'row', gap: COL_GAP },
  lane: { flex: 1, position: 'relative', minWidth: 0 },
  tick: { position: 'absolute', left: 0, right: 4, textAlign: 'right', fontSize: 12, lineHeight: 14 },
  line: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  cell: { position: 'absolute', left: 0, right: 0, borderRadius: 4, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, right: 0, top: 0 },
  label: { paddingHorizontal: 4, paddingTop: 3, fontSize: 12, lineHeight: 15 },
  now: { position: 'absolute', left: -2, right: -2, height: 2, marginTop: -1 },
  bold: { fontWeight: '700' },
});
