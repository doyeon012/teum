// 시간표 탭의 한 주 그리드(11-18 시안 — 에브리타임처럼 이번 주 · 오늘 시간표가 메인).
// 요일 7칸 × 시각(8~24시). 내 일정(근무 · 수업 · 이번 주만 다른 일정)은 회색 칸 + 이름, 쉬기 · 쉬는 날은 더 옅은 칸 + 이름(12-08 #209), 틈은 연한 포인트색 칸(테두리 없음 — 11-18 도연 '겉에 초록 이상해'),
// 채운 만큼 위에서부터 진한 포인트색.
// (12-04 #207) 틈에 넣은 계획은 조금 더 진한 포인트색 칸 + 챌린지 이름. 틈 칸을 누르면 계획 넣기, 계획 칸을 누르면 고치기(onPiece · onPlan 을 줄 때만).
// 오늘 요일 머리는 글자색 바탕, 오늘 칸에 지금 시각 선. 색은 배경 · 글자 · 포인트 셋(11-12).
// (12-09 #212) 한 시간 높이(hourH)는 크게 고정(60) — 계획 · 일정 이름이 줄바꿈되어 다 보이게. 화면보다 길면 viewH 높이 안에서 세로로 스크롤(요일 머리는 고정),
// 열면 지금 시각 근처. 계획을 넣을 수 있는 빈 틈 칸에는 옅은 '+'.
import { type ComponentRef, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Pressable, Text } from '@/components/ui';
import { minutesKo } from '@/lib/time';
import { hhmm } from '@/lib/today-gaps';
import { DAY_NAMES } from '@/lib/timetable-draft';
import { type TableBlock, tableHours } from '@/lib/week-view';
import { usePalette } from '@/lib/use-palette';

export type TablePiece = { weekday: number; startMin: number; endMin: number; filledMinutes: number };
export type TablePlan = {
  id: string;
  weekday: number;
  startMin: number;
  endMin: number;
  challengeName: string;
  done: boolean;
};

// 연한 포인트색 — 틈 색을 사용자가 바꿔도(설정 › 화면) 같은 비율로
const tint = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}38` : hex);
// 계획 칸 — 빈 틈보다 진하고 채움(꽉 찬 색)보다 옅게
const planTint = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}80` : hex);

// 쉬기 · 쉬는 날 칸 — 일정보다 옅은 바탕(글자는 그대로 — 대비 #199)
const faint = (hex: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}8c` : hex);

const AXIS = 16; // 왼쪽 시각 글자 칸
const COL_GAP = 3; // 칸을 넓게 — 네 글자 이름('AI 동향')이 한 줄에(12-09 #212)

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
  viewH,
  plans = [],
  pieceOpen,
  onPiece,
  onPlan,
}: {
  blocks: TableBlock[];
  pieces: TablePiece[];
  dates: number[];
  todayIdx: number | null;
  nowMin: number | null;
  hourH: number;
  viewH?: number; // 그리드가 이보다 길면 이 높이 안에서 세로 스크롤
  plans?: TablePlan[];
  pieceOpen?: (piece: TablePiece) => boolean; // 누를 수 있는 틈(지난 틈은 그림만)
  onPiece?: (piece: TablePiece) => void;
  onPlan?: (plan: TablePlan) => void;
}) {
  const c = usePalette();
  const { from, to } = tableHours([...blocks, ...pieces]);
  const H = (to - from) * hourH;
  const y = (m: number) => ((Math.min(Math.max(m, from * 60), to * 60) - from * 60) / 60) * hourH;
  const ticks: number[] = [];
  for (let h = from + (hourH >= 40 ? 0 : from % 2); h <= to; h += hourH >= 40 ? 1 : 2) ticks.push(h);
  const filledOf = (d: number) => pieces.filter((p) => p.weekday === d).reduce((a, p) => a + p.filledMinutes, 0);
  // 칸 안 글자 — 낮은 칸은 위 여백을 줄여 30분 칸(30px)에도 두 줄
  const padTop = (h: number) => (h < 34 ? 1 : 3);
  const lines = (h: number) => Math.max(1, Math.floor((h - 1 - padTop(h)) / 14));
  const scroll = !!viewH && viewH < H;
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const known = nowMin !== null;
  // 열면 지금 시각이 위에서 1/4 쯤에 오게(오늘 정보가 늦게 오면 그때 한 번 더)
  useEffect(() => {
    if (!scroll || !viewH) return;
    const focus = nowMin ?? pieces.reduce((m, p) => Math.min(m, p.startMin), 24 * 60);
    ref.current?.scrollTo({ y: Math.max(0, Math.min(H - viewH, y(focus) - viewH / 4)), animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 한 번 · 오늘 정보가 왔을 때만(스크롤한 뒤 다시 끌어가지 않게)
  }, [scroll, known]);

  return (
    <View
      accessible={!onPiece && !onPlan} // 칸을 누를 수 있으면 통째로 한 덩어리로 읽히지 않게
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

      <ScrollView
        ref={ref}
        style={{ height: scroll ? viewH : H }}
        scrollEnabled={scroll}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
      >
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
                      style={[styles.cell, { top, height: h - 1, backgroundColor: b.rest ? faint(c.soft) : c.soft }]}
                    >
                      {h >= 18 ? (
                        <Text
                          kind="xs"
                          color="inkSub"
                          numberOfLines={lines(h)}
                          style={[styles.label, { paddingTop: padTop(h) }]}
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
                  const open = !!onPiece && (pieceOpen ? pieceOpen(p) : true);
                  const Cell = open ? Pressable : View;
                  return (
                    <Cell
                      key={`p${p.startMin}`}
                      {...(open && onPiece
                        ? {
                            onPress: () => onPiece(p),
                            accessibilityRole: 'button' as const,
                            accessibilityLabel: `${d}요일 ${hhmm(p.startMin)}부터 ${hhmm(p.endMin)}까지 틈, 계획 넣기`,
                          }
                        : {})}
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
                      ) : open &&
                        h >= 30 &&
                        !plans.some((n) => n.weekday === i && n.startMin < p.endMin && n.endMin > p.startMin) ? (
                        <Text
                          kind="sub"
                          color="teum"
                          style={styles.plus}
                          accessibilityElementsHidden
                          importantForAccessibility="no"
                        >
                          +
                        </Text>
                      ) : null}
                    </Cell>
                  );
                })}
              {plans
                .filter((p) => p.weekday === i && p.endMin > from * 60 && p.startMin < to * 60)
                .map((p) => {
                  const top = y(p.startMin);
                  const h = Math.max(4, y(p.endMin) - top);
                  const Cell = onPlan ? Pressable : View;
                  return (
                    <Cell
                      key={`n${p.id}`}
                      {...(onPlan
                        ? {
                            onPress: () => onPlan(p),
                            accessibilityRole: 'button' as const,
                            accessibilityLabel: `${d}요일 ${hhmm(p.startMin)} ${p.challengeName} 계획${p.done ? ', 함' : ''}, 고치기`,
                          }
                        : {})}
                      style={[styles.cell, { top, height: h - 1, backgroundColor: planTint(c.teum) }]}
                    >
                      {h >= 18 ? (
                        <Text
                          kind="xs"
                          numberOfLines={lines(h)}
                          style={[styles.label, styles.bold, { paddingTop: padTop(h) }, p.done && styles.done]}
                        >
                          {p.challengeName}
                        </Text>
                      ) : null}
                    </Cell>
                  );
                })}
              {i === todayIdx && nowMin !== null && nowMin > from * 60 && nowMin < to * 60 ? (
                <View style={[styles.now, { top: y(nowMin), backgroundColor: c.ink }]} />
              ) : null}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', paddingBottom: 8, gap: COL_GAP },
  col: { flex: 1, alignItems: 'center', minWidth: 0 },
  dayBox: { alignItems: 'center', borderRadius: 8, paddingVertical: 2, width: '100%', maxWidth: 38 },
  body: { flexDirection: 'row', gap: COL_GAP },
  lane: { flex: 1, position: 'relative', minWidth: 0 },
  tick: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 12, lineHeight: 14 },
  line: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  cell: { position: 'absolute', left: 0, right: 0, borderRadius: 4, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, right: 0, top: 0 },
  label: { paddingHorizontal: 2, paddingTop: 3, fontSize: 12, lineHeight: 14 },
  plus: { textAlign: 'center', paddingTop: 4, fontWeight: '700', opacity: 0.7 },
  now: { position: 'absolute', left: -2, right: -2, height: 2, marginTop: -1 },
  bold: { fontWeight: '700' },
  done: { textDecorationLine: 'line-through', opacity: 0.6 },
});
