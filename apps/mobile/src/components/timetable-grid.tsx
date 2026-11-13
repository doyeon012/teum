// 3번 시간표의 요일×시간 그리드 (grill 10-21 · 이슈 '기본 시간표 입력'). 칸 계산은 lib/timetable-grid.ts.
// 만들기: 빈 칸에서 30분 칸 드래그 — 손가락은 길게 눌러, 마우스는 바로. 빈 칸 한 번 누르기 = 1시간(#164). 블록 누르기 = 고치기.
// 내 고정 일정·출퇴근 블록 끌기(#169): 같은 규칙(손가락 길게 · 마우스 바로)으로 옮기기 — 위아래 15분 · 옆으로 다른 요일,
// 블록 아래 손잡이에서 시작하면 끝 시각만. 누른 그 요일 한 줄만 바뀐다. 놓은 뒤 겹침 · 토스트는 화면이(onMove).
// 위·아래 끝으로 끌면 그리드가 따라 스크롤(끌기 셋 다).
// 요일 머리를 누르면 그 요일 그대로 다른 요일에 복사(#164). 아래 안내 줄은 뺐다(11-13 #165 도연 '설명 필요 없어').
// 스크린 리더는 고정 일정 블록과 화면의 '+ 직접' 칩으로(빈 칸은 버튼이 아니다).
import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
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
  draggable,
  endsHere,
  layoutPieces,
  moveClash,
  movedBlock,
  onGrip,
  type Piece,
  pieceAt,
  SLOT,
  SLOTS,
  slotAt,
  slotRange,
  snapDelta,
} from '@/lib/timetable-grid';
import { usePalette } from '@/lib/use-palette';

const ROW = 22; // 30분 칸 높이 — 화면 높이를 재기 전 처음 값(grill Q8)
const MIN_ROW = 12; // 화면이 아주 낮으면 이보다 작게는 안 줄이고 스크롤
const GUTTER = 28;
const LONG_PRESS = 350; // 0.35초(#169 — 블록 집기와 빈 칸 끌기가 같은 손짓)
const SIDE = 0.3; // 근무 안 식사 띠 = 칸 오른쪽 30%
const GRIP = 10; // 손잡이 = 블록 아래 10px(짧은 블록은 아래 절반)
const EDGE = 36; // 그리드 위·아래 끝 이만큼 안으로 끌면 따라 스크롤
const AUTO = 8; // 스크롤 한 번(16ms)에 최대 px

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

// new = 빈 칸 끌어 만들기, move/resize = 있는 블록(#169). next = 놓으면 될 블록, clash = 그 자리에서 겹치는 것.
type Drag =
  | { kind: 'new'; day: number; from: number; to: number }
  | { kind: 'move' | 'resize'; index: number; next: BlockInput; clash: BlockInput | null };
const stopScroll = (ev: TouchEvent) => ev.preventDefault(); // 붙이고 뗄 때 같은 함수여야 해서 밖에 둔다

export function TimetableGrid({
  basic,
  fixed,
  wake,
  onCreate,
  onEditFixed,
  onEditBasic,
  onDayPress,
  onMove,
}: {
  basic: BlockInput[];
  fixed: BlockInput[];
  wake: number;
  onCreate: (day: number, start: number, end: number) => void;
  onEditFixed: (index: number) => void;
  onEditBasic: () => void;
  onDayPress?: (day: number) => void;
  onMove: (index: number, next: BlockInput, mode: 'move' | 'resize') => void; // 바뀐 게 있을 때만. 겹침 검사는 화면이 한 번 더
}) {
  const c = usePalette();
  const pieces = useMemo(() => layoutPieces(basic, fixed), [basic, fixed]);
  // 보이는 창(11-13 #165 도연 '새벽까지 다 그릴 필요 없이 스크롤 없이 한 번에'): 일어나는 시각(또는 더 이른 내 일정)의 정시 ~ 24시.
  // 칸 높이는 그 창이 그리드 높이에 꼭 맞게. lo = 창 맨 위 칸 번호(30분 칸).
  const lo = useMemo(() => {
    let m = Math.floor(wake / 60) * 60;
    for (const p of pieces)
      if (p.tone === 'fixed' || p.tone === 'commute') m = Math.min(m, Math.floor(p.start / 60) * 60);
    return Math.max(0, m) / SLOT;
  }, [pieces, wake]);
  const [availH, setAvailH] = useState(0);
  const row = availH ? Math.max(MIN_ROW, availH / (SLOTS - lo)) : ROW;
  const yOf = (min: number) => (min / SLOT - lo) * row; // 하루 안 분 → 그리드 y
  const minOf = (y: number) => (y / row + lo) * SLOT; // 그리드 y → 하루 안 분
  const slotOf = (y: number) => Math.min(SLOTS - 1, lo + slotAt(y, row));
  const [colW, setColW] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const startRef = useRef({ x: 0, y: 0 }); // 누른 자리 — 마우스는 4px 움직인 뒤 활성화돼서, 활성화 때 좌표를 쓰면 한 칸 밀린다
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const bodyRef = useRef<ComponentRef<typeof View>>(null);
  const scrollY = useRef(0);
  const viewH = useRef(0);
  const last = useRef({ x: 0, y: 0, scroll: 0 }); // 마지막 손가락 자리(그리드 기준) + 그때 스크롤 — 자동 스크롤 중엔 손이 멈춰도 칸이 바뀐다
  const auto = useRef<ReturnType<typeof setInterval> | null>(null);
  const speed = useRef(0);

  const open = (p: Piece) => (p.ref.source === 'fixed' ? onEditFixed(p.ref.index) : onEditBasic());
  const hitAt = (x: number, y: number) => {
    if (!colW) return { day: 0, slot: 0, piece: null };
    const day = dayAt(x, colW);
    const slot = slotOf(y);
    const right = x - day * colW > colW * (1 - SIDE);
    return { day, slot, piece: pieceAt(pieces, day, Math.floor(minOf(y)), right) };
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

  // 손 자리(그리드 기준 좌표) → 끌기 상태. 칸이 바뀔 때만 다시 그린다.
  const follow = (x: number, y: number) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.kind === 'new') {
      const to = slotOf(y);
      if (to !== d.to) setBoth({ ...d, to }); // 한 요일 안에서 위아래만
      return;
    }
    const st = startRef.current;
    const next = movedBlock(fixed[d.index], {
      mode: d.kind,
      dDay: d.kind === 'move' && colW ? dayAt(x, colW) - dayAt(st.x, colW) : 0,
      dMin: snapDelta(y - st.y, row),
    });
    if (next.weekday === d.next.weekday && next.startMin === d.next.startMin && next.endMin === d.next.endMin) return;
    setBoth({ ...d, next, clash: moveClash(basic, fixed, d.index, next) });
  };
  // 위·아래 끝 EDGE 안이면 그쪽으로 스크롤하면서, 손은 그대로라 그만큼 아래·위 칸으로 따라간다. 속도는 끝에 가까울수록 빠르게.
  const stopAuto = () => {
    if (auto.current) clearInterval(auto.current);
    auto.current = null;
  };
  const autoScroll = () => {
    const inView = last.current.y - last.current.scroll; // 손가락이 보이는 창 위에서 몇 px
    speed.current =
      inView < EDGE
        ? -Math.ceil((Math.min(EDGE, EDGE - inView) / EDGE) * AUTO)
        : inView > viewH.current - EDGE
          ? Math.ceil((Math.min(EDGE, inView - viewH.current + EDGE) / EDGE) * AUTO)
          : 0;
    if (!speed.current) return stopAuto();
    if (auto.current) return;
    auto.current = setInterval(() => {
      const max = Math.max(0, (SLOTS - lo) * row - viewH.current);
      const y = Math.min(max, Math.max(0, scrollY.current + speed.current));
      if (y === scrollY.current || !dragRef.current) return stopAuto();
      scrollY.current = y;
      scrollRef.current?.scrollTo({ y, animated: false });
      const { x, y: y0, scroll } = last.current;
      follow(x, y0 + (y - scroll));
    }, 16);
  };
  useEffect(
    () => () => {
      if (auto.current) clearInterval(auto.current);
    },
    [],
  );

  const pan = usePanGesture({
    runOnJS: true, // 칸이 바뀔 때만 setState — 15·30분 단위라 드래그 한 번에 몇 번뿐
    // 스프레드는 worklets 바벨 플러그인이 못 받는다 — 값으로 나눔
    minDistance: finePointer ? 4 : undefined,
    activateAfterLongPress: finePointer ? undefined : LONG_PRESS,
    onBegin: (e) => {
      startRef.current = { x: e.x, y: e.y };
    },
    onActivate: (e) => {
      const st = startRef.current;
      const hit = hitAt(st.x, st.y);
      last.current = { x: e.x, y: e.y, scroll: scrollY.current };
      if (hit.piece?.ref.source === 'fixed') {
        // 내 고정 일정·출퇴근 — 집어서 옮기기, 손잡이면 늘리기(#169)
        const { index } = hit.piece.ref;
        const grip = onGrip(hit.piece, minOf(st.y), (GRIP / row) * SLOT);
        if (Platform.OS === 'web') navigator.vibrate?.(10); // 떠올랐다는 신호(안 되는 브라우저는 그냥 지나감)
        setBoth({ kind: grip ? 'resize' : 'move', index, next: fixed[index], clash: null });
        follow(e.x, e.y);
        return;
      }
      if (hit.piece) return open(hit.piece); // 기본 생활 위에서 시작하면 끌기가 아니라 기본 생활 시트
      setBoth({ kind: 'new', day: hit.day, from: hit.slot, to: slotOf(e.y) });
    },
    onUpdate: (e) => {
      if (!dragRef.current) return;
      last.current = { x: e.x, y: e.y, scroll: scrollY.current };
      follow(e.x, e.y);
      autoScroll();
    },
    onDeactivate: (e) => {
      stopAuto();
      const d = dragRef.current;
      setBoth(null);
      if (!d || e.canceled) return;
      if (d.kind === 'new') {
        const { start, end } = slotRange(d.from, d.to);
        return onCreate(d.day, start, end);
      }
      const b = fixed[d.index];
      if (d.next.weekday !== b.weekday || d.next.startMin !== b.startMin || d.next.endMin !== b.endMin)
        onMove(d.index, d.next, d.kind);
    },
    onFinalize: () => {
      stopAuto();
      setBoth(null);
    },
  });
  const tap = useTapGesture({
    runOnJS: true,
    maxDistance: 10, // 기본은 무제한 — 옆으로 휙 쓸어도 탭이 돼 시트가 뜨던 것(리뷰 10-21)
    onActivate: (e) => {
      const hit = hitAt(e.x, e.y);
      if (hit.piece)
        open(hit.piece); // 짧게 누르기 = 고치기 시트 — 끌기 없이도 다 된다(#169, WCAG 드래그 대안)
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
  const range = drag?.kind === 'new' ? slotRange(drag.from, drag.to) : null;
  const moving = drag && drag.kind !== 'new' ? drag : null;
  const lifted = useMemo(() => (moving ? layoutPieces([], [moving.next]) : []), [moving]);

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
        scrollEventThrottle={16}
        onScroll={(e) => {
          scrollY.current = e.nativeEvent.contentOffset.y;
        }}
        showsVerticalScrollIndicator={false} // 웹에선 막대가 일요일 칸을 덮는다. 왼쪽 시각이 스크롤된다는 걸 보여 줌
        onLayout={(e) => {
          viewH.current = e.nativeEvent.layout.height;
          setAvailH(e.nativeEvent.layout.height);
        }}
      >
        <View style={styles.row}>
          <View style={{ width: GUTTER }} importantForAccessibility="no-hide-descendants">
            {Array.from({ length: 24 }, (_, h) =>
              h * 2 > lo ? (
                <Text key={h} kind="xs" color="inkSub" num style={[styles.hour, { top: yOf(h * 60) - 8 }]}>
                  {h}
                </Text>
              ) : null,
            )}
          </View>
          <GestureDetector gesture={gesture} userSelect="none">
            <View
              ref={bodyRef}
              // @ts-expect-error dataSet 은 react-native-web 전용(→ data-timetable-grid) — 위 CSS 가 잡는다
              dataSet={{ timetableGrid: '' }}
              style={[styles.body, { height: (SLOTS - lo) * row, backgroundColor: c.surface }]}
              onLayout={(e) => setColW(e.nativeEvent.layout.width / 7)}
            >
              {Array.from({ length: 24 }, (_, h) =>
                h * 2 > lo ? (
                  <View key={h} style={[styles.hLine, { top: yOf(h * 60), backgroundColor: c.line }]} />
                ) : null,
              )}
              {colW
                ? pieces.map((p, i) => {
                    const h = ((p.end - p.start) / SLOT) * row;
                    const w = p.side ? colW * SIDE : colW;
                    const fixedHead = (p.tone === 'fixed' || p.tone === 'commute') && !p.cont;
                    const inset = band(p) ? 0 : 1; // 띠는 칸에 꽉 붙여 배경처럼, 블록은 1px 띄워 덩어리로
                    const held = !!moving && p.ref.source === 'fixed' && p.ref.index === moving.index; // 집은 블록의 원래 자리는 흐리게
                    const grip = draggable(p) && endsHere(p) && h >= row && !p.side; // 손잡이 표시(30분 이상 블록만 — 짧은 건 아래 절반이 손잡이)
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
                            top: yOf(p.start),
                            height: Math.max(h - inset, 2),
                            left: p.day * colW + (p.side ? colW - w : 0) + inset,
                            width: w - inset * 2,
                          },
                          held && styles.held,
                        ]}
                      >
                        {/* 이름은 1시간 이상인 조각에만. 고정 일정은 이어진 조각엔 안 씀(같은 이름 두 번). 기본 생활은 잠만(긴 새벽 조각) —
                            식사·준비가 뭔지는 위 기본 생활 줄에 있다 */}
                        {h >= row * 2 &&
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
                        {grip ? (
                          <View
                            style={[styles.grip, { backgroundColor: p.tone === 'fixed' ? c.onAccent : c.inkSub }]}
                          />
                        ) : null}
                      </RNPressable>
                    );
                  })
                : null}
              {/* 요일 세로선은 조각 위에 — 7일 같은 잠·준비 띠가 요일 구분 없는 한 줄로 보이던 것(리뷰 10-23). 블록은 1px 띄워 선과 안 겹친다 */}
              {Array.from({ length: 6 }, (_, d) => (
                <View key={d} style={[styles.vLine, { left: (d + 1) * colW, backgroundColor: c.line }]} />
              ))}
              {range && drag?.kind === 'new' ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.piece,
                    styles.drag,
                    {
                      backgroundColor: c.soft,
                      borderColor: c.accent,
                      top: yOf(range.start),
                      height: ((range.end - range.start) / SLOT) * row - 1,
                      left: drag.day * colW + 1,
                      width: colW - 2,
                    },
                  ]}
                >
                  <Text kind="xs" color="accent" num style={[styles.pieceLabel, styles.tight]}>
                    {`${clock(range.start)}\n${clock(range.end)}`}
                  </Text>
                </View>
              ) : null}
              {/* 집은 블록(#169) — 떠오른 그림자 + 지금 놓으면 될 요일·시각. 겹치면 점선 + '겹침'(놓으면 원래 자리로) */}
              {moving && colW
                ? lifted.map((p, i) => (
                    <View
                      key={`lift${i}`}
                      pointerEvents="none"
                      style={[
                        styles.piece,
                        styles.lift,
                        {
                          backgroundColor: c.surface,
                          borderColor: moving.clash ? c.inkSub : c.accent,
                          borderStyle: moving.clash ? 'dashed' : 'solid',
                          top: yOf(p.start),
                          height: Math.max(((p.end - p.start) / SLOT) * row - 1, 6),
                          left: p.day * colW + 1,
                          width: colW - 2,
                        },
                      ]}
                    >
                      {p.cont ? null : (
                        <Text
                          kind="xs"
                          color={moving.clash ? 'inkSub' : 'accent'}
                          num
                          style={[styles.pieceLabel, styles.tight]}
                        >
                          {`${clock(p.block.startMin)}\n${clock(p.block.endMin)}${moving.clash ? '\n겹침' : ''}`}
                        </Text>
                      )}
                    </View>
                  ))
                : null}
            </View>
          </GestureDetector>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  grow: { flex: 1 },
  head: { flexDirection: 'row', borderBottomWidth: 1 },
  dayBtn: { flex: 1, minHeight: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  dayName: { textAlign: 'center', fontWeight: '600' },
  row: { flexDirection: 'row' },
  hour: { position: 'absolute', right: 6 },
  body: { flex: 1, overflow: 'hidden', pointerEvents: 'box-only' },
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
  drag: { borderWidth: 1.5, zIndex: 1, paddingHorizontal: 1 },
  tight: { letterSpacing: -0.4 }, // 320 폭 칸(≈40px)에 '09:30'이 한 줄로
  held: { opacity: 0.35 },
  lift: { borderWidth: 1.5, zIndex: 2, paddingHorizontal: 1, boxShadow: '0 6px 16px rgba(0,0,0,0.28)' },
  grip: {
    position: 'absolute',
    bottom: 2,
    left: '50%',
    marginLeft: -7,
    width: 14,
    height: 3,
    borderRadius: 2,
    opacity: 0.7,
  },
});
