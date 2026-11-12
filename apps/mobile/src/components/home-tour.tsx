// 첫 홈 둘러보기(#165 첫인상 · 시안 https://claude.ai/artifact/F5VRyTAyZv7DARBNt9KrLB) — 짚는 곳만 밝게, 말풍선 하나, 다섯 단계.
// 챌린지가 하나 이상 있는 홈에 처음 왔을 때 한 번(이 기기 · 계정마다 `teum.tour.{userId}`), 설정 › '홈 둘러보기'로 다시.
// 말풍선은 카드 색 + 초록 포인트(11-11 도연 — 반전색 흰 덩어리가 튀었음). 짚을 곳은 화면이 useTourTarget(이름)으로 표시해 둔다.
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Modal, Pressable as RNPressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Text } from '@/components/ui';
import { kvDelete, kvGet, kvSet } from '@/lib/kv';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

type Target = 'now' | 'pick' | 'dock' | 'week' | 'gear';
type Rect = { x: number; y: number; w: number; h: number };
type ViewEl = ComponentRef<typeof View>;

const STEPS: { key: Target; title: string; body: string }[] = [
  {
    key: 'now',
    title: '지금 틈',
    body: '오늘 일정과 잠을 빼고 비는 시간이에요. 지금 틈이 몇 분 남았는지, 틈 안에서 얼마나 채웠는지가 여기 나와요.',
  },
  {
    key: 'pick',
    title: '+15분',
    body: '줄 오른쪽 +15분을 누르면 바로 기록돼요. 잘못 눌렀으면 아래 토스트의 되돌리기로 지워요. 횟수 챌린지는 +1회.',
  },
  {
    key: 'dock',
    title: '아래 기록 바',
    body: '챌린지를 고르고 +15분 · +30분. 오른쪽 ⋯ 에서 타이머를 켜거나 시작·끝 시각을 넣어 기록해요.',
  },
  {
    key: 'week',
    title: '이번 주',
    body: '요일마다 비는 시간과 채운 만큼을 한 줄씩 봐요. 시간표 고치기 · 이번 주만 다른 일정도 여기서.',
  },
  {
    key: 'gear',
    title: '설정',
    body: '시간표 · 알림 · 화면은 오른쪽 위 톱니에서. 이 둘러보기도 설정에서 다시 볼 수 있어요.',
  },
];

// 짚을 곳 — 화면이 ref 를 달아 두면 둘러보기가 그때그때 잰다(탭 바처럼 다른 파일에 있어도 된다)
const targets = new Map<Target, { current: ViewEl | null }>();
export function useTourTarget(name: Target) {
  const ref = useRef<ViewEl | null>(null);
  useEffect(() => {
    targets.set(name, ref);
    return () => {
      if (targets.get(name) === ref) targets.delete(name);
    };
  }, [name]);
  return ref;
}

export const tourKey = (userId: string) => `teum.tour.${userId}`;
export const tourSeen = (userId: string) => kvGet(tourKey(userId)) !== null;
export const resetTour = (userId: string) => kvDelete(tourKey(userId));

const measure = (name: Target) =>
  new Promise<Rect | null>((resolve) => {
    const el = targets.get(name)?.current;
    if (!el) return resolve(null);
    el.measureInWindow((x, y, w, h) => resolve(w > 0 && h > 0 ? { x, y, w, h } : null));
  });

export function HomeTour({ userId, onDone }: { userId: string; onDone: () => void }) {
  const c = usePalette();
  const { width: W, height: H } = useWindowDimensions();
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [tipH, setTipH] = useState(0);

  // 단계가 바뀌거나 창 크기가 바뀌면 다시 잰다. 처음엔 화면이 자리 잡을 시간을 조금
  useEffect(() => {
    let alive = true;
    const t = setTimeout(
      () => {
        void measure(STEPS[i].key).then((r) => alive && setRect(r));
      },
      i === 0 ? 350 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [i, W, H]);

  const finish = () => {
    kvSet(tourKey(userId), '1');
    onDone();
  };
  const last = i === STEPS.length - 1;
  const step = STEPS[i];
  const pad = 6;
  const r = rect ? { x: rect.x - pad, y: rect.y - pad, w: rect.w + pad * 2, h: rect.h + pad * 2 } : null;
  // 말풍선은 짚는 곳 아래, 아래 공간이 모자라면 위
  const below = r ? r.y + r.h + 12 + tipH < H - 16 : true;
  const tipTop = r ? (below ? r.y + r.h + 12 : Math.max(16, r.y - tipH - 12)) : H / 3;
  const scrim = 'rgba(0,0,0,0.42)';

  return (
    <Modal transparent visible animationType="fade" onRequestClose={finish}>
      <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
        {/* 밝은 구멍 = 네 장의 어두운 판 */}
        {r ? (
          <>
            <View
              style={[styles.dim, { left: 0, top: 0, width: W, height: Math.max(0, r.y), backgroundColor: scrim }]}
            />
            <View style={[styles.dim, { left: 0, top: r.y + r.h, width: W, bottom: 0, backgroundColor: scrim }]} />
            <View
              style={[styles.dim, { left: 0, top: r.y, width: Math.max(0, r.x), height: r.h, backgroundColor: scrim }]}
            />
            <View style={[styles.dim, { left: r.x + r.w, top: r.y, right: 0, height: r.h, backgroundColor: scrim }]} />
            <View
              pointerEvents="none"
              style={[styles.ring, { left: r.x, top: r.y, width: r.w, height: r.h, borderColor: c.teum }]}
            />
          </>
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]} />
        )}
        <View
          onLayout={(e) => setTipH(e.nativeEvent.layout.height)}
          accessibilityLiveRegion="polite"
          style={[
            styles.tip,
            { top: tipTop, left: Math.max(16, (W - 520) / 2), right: Math.max(16, (W - 520) / 2) },
            { backgroundColor: c.surface, borderColor: c.line },
          ]}
        >
          {/* 몇 번째인지는 아래 점 다섯 개로만(11-12 도연 — 초록 '1/5' 글자는 뺌). 화면 읽기엔 제목 앞에 */}
          <Text kind="strong" accessibilityLabel={`${i + 1}/${STEPS.length}단계, ${step.title}`}>
            {step.title}
          </Text>
          <Text kind="sub" color="inkSub">
            {step.body}
          </Text>
          <View style={styles.act}>
            {!last ? (
              <RNPressable onPress={finish} accessibilityRole="button" hitSlop={8} style={styles.skip}>
                <Text kind="sub" color="inkSub" style={styles.bold}>
                  건너뛰기
                </Text>
              </RNPressable>
            ) : null}
            <View style={styles.dots} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              {STEPS.map((s, k) => (
                <View
                  key={s.key}
                  style={[styles.dot, { backgroundColor: k === i ? c.ink : c.track }, k === i && styles.dotOn]}
                />
              ))}
            </View>
            <RNPressable
              onPress={() => (last ? finish() : setI(i + 1))}
              accessibilityRole="button"
              style={({ pressed }) => [styles.next, { backgroundColor: c.teum, opacity: pressed ? 0.85 : 1 }]}
            >
              <Text kind="sub" style={[styles.bold, { color: '#FFFFFF' }]}>
                {last ? '시작하기' : '다음'}
              </Text>
            </RNPressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: { position: 'absolute' },
  ring: { position: 'absolute', borderWidth: 2, borderRadius: radius.l },
  tip: {
    position: 'absolute',
    borderRadius: radius.l,
    borderWidth: 1,
    padding: space.l,
    gap: 6,
    boxShadow: '0 10px 30px rgba(0,0,0,0.22)',
  },
  act: { flexDirection: 'row', alignItems: 'center', gap: space.s, marginTop: space.xs },
  skip: { minHeight: 40, justifyContent: 'center' },
  dots: { flex: 1, flexDirection: 'row', gap: 4, alignItems: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  dotOn: { width: 16 },
  next: { minHeight: 40, paddingHorizontal: space.l, borderRadius: radius.m, justifyContent: 'center' },
  bold: { fontWeight: '700' },
});
