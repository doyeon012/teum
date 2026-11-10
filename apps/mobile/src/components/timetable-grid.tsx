// 3번 시간표의 요일×시간 그리드 (grill 10-21 · 이슈 '기본 시간표 입력'). 칸 계산은 lib/timetable-grid.ts.
// 만들기: 빈 칸에서 30분 칸 드래그 — 손가락은 길게 눌러, 마우스는 바로. 빈 칸 한 번 누르기 = 1시간(#164). 블록 누르기 = 고치기.
// 요일 머리를 누르면 그 요일 그대로 다른 요일에 복사(#164). 아래 안내 한 줄이 이걸 다 말해 준다(운영에서 '끌기가 안 돼요' — 길게 눌러야 하는 걸 몰랐음).
// 스크린 리더는 고정 일정 블록과 화면의 '+ 직접' 칩으로(빈 칸은 버튼이 아니다).
import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { Platform, Pressable as RNPressable, StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  ScrollView,
  useExclusiveGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';

import { Text } from '@/components/ui';
import type { BlockInput } from '@/lib/api';
import { radius } from '@/lib/theme';
import { blockText, clock, DAY_NAMES } from '@/lib/timetable-draft';
import {
  dayAt,
  initialScrollMin,
  layoutPieces,
  type Piece,
  pieceAt,
  SLOT,
  SLOTS,
  slotAt,
  slotRange,
} from '@/lib/timetable-grid';
import { usePalette } from '@/lib/use-palette';

const ROW = 22; // 30분 칸 높이 (화면 보고 조정, grill Q8)
const GUTTER = 28;
const LONG_PRESS = 300;
const SIDE = 0.3; // 근무 안 식사 띠 = 칸 오른쪽 30%

// 마우스면 바로 끌고, 손가락이면 길게 눌러 — 스크롤과 안 부딪히게(grill Q2). 기기 이름이 아니라 입력 능력으로 판단.
const finePointer =
  Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches;

// 웹 손가락: 길게 누르기 전엔 브라우저가 세로 스크롤(pan-y). RNGH 웹은 제스처 설정이 바뀔 때마다(렌더마다 콜백이 새로 생김)
// touch-action 을 none 으로 되돌려서 그리드 위에서 스크롤이 안 됐다(10-21 ego-lite) → CSS !important 로 고정.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = '[data-timetable-grid] { touch-action: pan-y !important; }';
  document.head.appendChild(style);
}

type Drag = { day: number; from: number; to: number };
const stopScroll = (ev: TouchEvent) => ev.preventDefault(); // 붙이고 뗄 때 같은 함수여야 해서 밖에 둔다

export function TimetableGrid({
  basic,
  fixed,
  wake,
  onCreate,
  onEditFixed,
  onEditBasic,
  onDayPress,
}: {
  basic: BlockInput[];
  fixed: BlockInput[];
  wake: number;
  onCreate: (day: number, start: number, end: number) => void;
  onEditFixed: (index: number) => void;
  onEditBasic: () => void;
  onDayPress?: (day: number) => void;
}) {
  const c = usePalette();
  const pieces = useMemo(() => layoutPieces(basic, fixed), [basic, fixed]);
  const [colW, setColW] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const startRef = useRef({ x: 0, y: 0 }); // 누른 자리 — 마우스는 4px 움직인 뒤 활성화돼서, 활성화 때 좌표를 쓰면 한 칸 밀린다
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const bodyRef = useRef<ComponentRef<typeof View>>(null);
  const scrolled = useRef(false);

  const open = (p: Piece) => (p.ref.source === 'fixed' ? onEditFixed(p.ref.index) : onEditBasic());
  const hitAt = (x: number, y: number) => {
    if (!colW) return { day: 0, slot: 0, piece: null };
    const day = dayAt(x, colW);
    const slot = slotAt(y, ROW);
    const right = x - day * colW > colW * (1 - SIDE);
    return { day, slot, piece: pieceAt(pieces, day, Math.floor((y / ROW) * SLOT), right) };
  };
  // 웹 손가락: 드래그 중에만 브라우저 스크롤을 막는다. 처음부터 non-passive touchmove 를 걸어 두면
  // 막지 않아도 그리드 위 스크롤이 죽는다(10-21 ego-lite) — 그래서 길게 눌러 시작된 순간 붙이고 끝나면 뗀다.
  const guard = (on: boolean) => {
    if (Platform.OS !== 'web') return;
    const node = bodyRef.current as unknown as HTMLElement | null;
    if (on) node?.addEventListener?.('touchmove', stopScroll, { passive: false });
    else node?.removeEventListener?.('touchmove', stopScroll);
  };
  const setBoth = (d: Drag | null) => {
    if (!!d !== !!dragRef.current) guard(!!d);
    dragRef.current = d;
    setDrag(d);
  };

  const pan = usePanGesture({
    runOnJS: true, // 칸이 바뀔 때만 setState — 30분 단위라 드래그 한 번에 몇 번뿐
    // 스프레드는 worklets 바벨 플러그인이 못 받는다 — 값으로 나눔
    minDistance: finePointer ? 4 : undefined,
    activateAfterLongPress: finePointer ? undefined : LONG_PRESS,
    onBegin: (e) => {
      startRef.current = { x: e.x, y: e.y };
    },
    onActivate: (e) => {
      const hit = hitAt(startRef.current.x, startRef.current.y);
      if (hit.piece) return open(hit.piece); // 블록 위에서 시작하면 드래그가 아니라 고치기
      setBoth({ day: hit.day, from: hit.slot, to: slotAt(e.y, ROW) });
    },
    onUpdate: (e) => {
      const d = dragRef.current;
      if (!d) return;
      const to = slotAt(e.y, ROW);
      if (to !== d.to) setBoth({ ...d, to }); // 한 요일 안에서 위아래만
    },
    onDeactivate: (e) => {
      const d = dragRef.current;
      setBoth(null);
      if (!d || e.canceled) return;
      const { start, end } = slotRange(d.from, d.to);
      onCreate(d.day, start, end);
    },
    onFinalize: () => setBoth(null),
  });
  const tap = useTapGesture({
    runOnJS: true,
    maxDistance: 10, // 기본은 무제한 — 옆으로 휙 쓸어도 탭이 돼 시트가 뜨던 것(리뷰 10-21)
    onActivate: (e) => {
      const hit = hitAt(e.x, e.y);
      if (hit.piece) open(hit.piece);
      else onCreate(hit.day, hit.slot * SLOT, Math.min((hit.slot + 2) * SLOT, 24 * 60)); // 한 번 누르면 1시간(#164)
    },
  });
  const gesture = useExclusiveGestures(pan, tap);

  // 기본 생활(잠·식사·준비) = 테두리 없는 옅은 띠(배경색), 고정 일정만 진한 블록 — 눈에 들어오는 건 내 일정(이슈 '시간표 다듬기')
  const band = (p: Piece) => !p.side && p.tone !== 'fixed' && p.tone !== 'commute';
  const tone = (p: Piece) =>
    p.side
      ? { backgroundColor: c.soft, borderColor: c.surface }
      : p.tone === 'fixed'
        ? { backgroundColor: c.inkSub, borderColor: c.surface } // 검정 덩어리 대신 회색(#133 점검) — 눈에 들어오는 건 비는 틈
        : p.tone === 'commute'
          ? { backgroundColor: c.soft, borderColor: c.surface } // 틈이지만 적어 둔 것 — 옅은 파랑(10-23)
          : { backgroundColor: c.bg, borderWidth: 0, borderRadius: 0 };
  const range = drag ? slotRange(drag.from, drag.to) : null;

  return (
    <View style={styles.wrap}>
      <View style={[styles.head, { borderColor: c.line }]}>
        <View style={{ width: GUTTER }} />
        {DAY_NAMES.map((d, i) => (
          <RNPressable
            key={d}
            onPress={() => onDayPress?.(i)}
            disabled={!onDayPress}
            accessibilityRole="button"
            accessibilityLabel={`${d}요일 그대로 다른 요일에 복사`}
            style={({ pressed }) => [styles.dayBtn, pressed && { backgroundColor: c.soft }]}
          >
            <Text kind="xs" color={i >= 5 ? 'teum' : 'inkSub'} style={styles.dayName}>
              {d}
            </Text>
          </RNPressable>
        ))}
      </View>
      <ScrollView
        ref={scrollRef}
        style={styles.grow}
        showsVerticalScrollIndicator={false} // 웹에선 막대가 일요일 칸을 덮는다. 왼쪽 시각이 스크롤된다는 걸 보여 줌
        onLayout={() => {
          if (scrolled.current) return;
          scrolled.current = true;
          scrollRef.current?.scrollTo({ y: (initialScrollMin(wake) / SLOT) * ROW, animated: false });
        }}
      >
        <View style={styles.row}>
          <View style={{ width: GUTTER }} importantForAccessibility="no-hide-descendants">
            {Array.from({ length: 24 }, (_, h) => (
              <Text key={h} kind="xs" color="inkSub" num style={[styles.hour, { top: h * 2 * ROW - 8 }]}>
                {h === 0 ? '' : h}
              </Text>
            ))}
          </View>
          <GestureDetector gesture={gesture} userSelect="none">
            <View
              ref={bodyRef}
              // @ts-expect-error dataSet 은 react-native-web 전용(→ data-timetable-grid) — 위 CSS 가 잡는다
              dataSet={{ timetableGrid: '' }}
              style={[styles.body, { backgroundColor: c.surface }]}
              onLayout={(e) => setColW(e.nativeEvent.layout.width / 7)}
            >
              {Array.from({ length: 24 }, (_, h) => (
                <View key={h} style={[styles.hLine, { top: h * 2 * ROW, backgroundColor: c.line }]} />
              ))}
              {colW
                ? pieces.map((p, i) => {
                    const h = ((p.end - p.start) / SLOT) * ROW;
                    const w = p.side ? colW * SIDE : colW;
                    const fixedHead = (p.tone === 'fixed' || p.tone === 'commute') && !p.cont;
                    const inset = band(p) ? 0 : 1; // 띠는 칸에 꽉 붙여 배경처럼, 블록은 1px 띄워 덩어리로
                    return (
                      // 손은 위의 제스처가 받고(pointerEvents none), 키보드·스크린 리더는 고정 일정 블록만 누른다
                      <RNPressable
                        key={i}
                        onPress={() => open(p)}
                        accessible={fixedHead}
                        importantForAccessibility={fixedHead ? 'yes' : 'no-hide-descendants'}
                        aria-hidden={!fixedHead} // RN 웹은 위 두 개를 버린다 — 잠·식사 조각이 빈 버튼으로 읽히던 것(리뷰 10-21)
                        accessibilityRole={fixedHead ? 'button' : undefined}
                        accessibilityLabel={fixedHead ? `${blockText(p.block)}, 고치기` : undefined}
                        tabIndex={fixedHead ? 0 : -1}
                        style={[
                          styles.piece,
                          tone(p),
                          {
                            top: (p.start / SLOT) * ROW,
                            height: Math.max(h - inset, 2),
                            left: p.day * colW + (p.side ? colW - w : 0) + inset,
                            width: w - inset * 2,
                          },
                        ]}
                      >
                        {/* 이름은 1시간 이상인 조각에만. 고정 일정은 이어진 조각엔 안 씀(같은 이름 두 번). 기본 생활은 잠만(긴 새벽 조각) —
                            식사·준비가 뭔지는 위 기본 생활 줄에 있다 */}
                        {h >= ROW * 2 &&
                        !p.side &&
                        !(p.cont && (p.tone === 'fixed' || p.tone === 'commute')) &&
                        p.tone !== 'basic' ? (
                          <Text
                            kind="xs"
                            color={p.tone === 'fixed' ? 'onAccent' : p.tone === 'commute' ? 'accent' : 'inkSub'}
                            numberOfLines={1}
                            style={styles.pieceLabel}
                          >
                            {p.block.label}
                          </Text>
                        ) : null}
                      </RNPressable>
                    );
                  })
                : null}
              {/* 요일 세로선은 조각 위에 — 7일 같은 잠·준비 띠가 요일 구분 없는 한 줄로 보이던 것(리뷰 10-23). 블록은 1px 띄워 선과 안 겹친다 */}
              {Array.from({ length: 6 }, (_, d) => (
                <View key={d} style={[styles.vLine, { left: (d + 1) * colW, backgroundColor: c.line }]} />
              ))}
              {range && drag ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.piece,
                    styles.drag,
                    {
                      backgroundColor: c.soft,
                      borderColor: c.accent,
                      top: (range.start / SLOT) * ROW,
                      height: ((range.end - range.start) / SLOT) * ROW - 1,
                      left: drag.day * colW + 1,
                      width: colW - 2,
                    },
                  ]}
                >
                  <Text kind="xs" color="accent" num style={styles.pieceLabel}>
                    {`${clock(range.start)}\n${clock(range.end)}`}
                  </Text>
                </View>
              ) : null}
            </View>
          </GestureDetector>
        </View>
      </ScrollView>
      <Text kind="xs" color="inkSub" style={[styles.tip, { borderColor: c.line }]} numberOfLines={2}>
        {finePointer
          ? '빈 칸을 누르면 1시간 · 끌면 원하는 만큼 · 요일을 누르면 그날 그대로 복사'
          : '빈 칸을 누르면 1시간 · 길게 눌러 끌면 원하는 만큼 · 요일을 누르면 그날 그대로 복사'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  grow: { flex: 1 },
  head: { flexDirection: 'row', borderBottomWidth: 1 },
  dayBtn: { flex: 1, minHeight: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  dayName: { textAlign: 'center', fontWeight: '600' },
  tip: { paddingHorizontal: 10, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, textAlign: 'center' },
  row: { flexDirection: 'row' },
  hour: { position: 'absolute', right: 6 },
  body: { flex: 1, height: SLOTS * ROW, pointerEvents: 'box-only' },
  hLine: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  vLine: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth },
  piece: {
    position: 'absolute',
    borderRadius: radius.s - 4,
    borderWidth: 1,
    overflow: 'hidden',
    paddingHorizontal: 3,
    paddingTop: 2,
    pointerEvents: 'none',
  },
  pieceLabel: { fontWeight: '600' },
  drag: { borderWidth: 1.5, zIndex: 1 },
});
