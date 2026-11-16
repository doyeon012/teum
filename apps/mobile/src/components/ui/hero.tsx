// 탭 맨 위 카드 머리(11-12 도연 '무드 톤 통일 — 어딘 크고 어딘 작고') — 홈 지금 틈 · 이번 주 · 챌린지가 같은 모양.
// 왼쪽 링 72(가운데 %) + 오른쪽 윗줄(강조색 작게) · 큰 숫자(display) · 아랫줄(회색).
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { Text } from './text';
import { haloOut, tickIn } from '@/lib/motion';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 채운 비율 글자 — 1% 미만이면 비움(링 점 + 옆 큰 숫자가 채운 걸 보여 줌). '<1%' 는 기호가 낯설었고(11-12 도연 '< 이거 뭐야'), 0% 는 기록이 안 된 줄 앎(#165)
export const pctShort = (ratio: number) => {
  const p = Math.floor(Math.min(1, Math.max(0, ratio)) * 100);
  return ratio > 0 && p === 0 ? '' : `${p}%`;
};

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const R = 23;
const LEN = 2 * Math.PI * R;
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

// 링 — 비율이 바뀌면 400ms 동안 차오른다(기록 피드백, 11-12 '손맛'). 다 채우는 순간(1 미만 → 1)과 pulseKey 가 바뀔 때 한 번 튄다.
// 줄인 움직임 설정이면 차오름 · 튐 없이 바로.
export function Ring({
  ratio,
  size = 72,
  pct = true,
  pulseKey,
}: {
  ratio: number;
  size?: number;
  pct?: boolean;
  pulseKey?: number;
}) {
  const c = usePalette();
  const reduced = useReducedMotion();
  const v = Math.max(0, Math.min(1, ratio));
  const shown = v > 0 ? Math.max(v, 0.03) : 0;
  const prog = useSharedValue(shown);
  const scale = useSharedValue(1);
  const prev = useRef(v);
  // 튈 때마다 테두리 하나가 퍼짐(key 로 다시 그림) — 렌더 중에 앞 값과 견줘 센다(effect 안 setState 금지)
  const [mark, setMark] = useState({ full: v >= 1, key: pulseKey, halo: 0 });
  if (mark.full !== v >= 1 || mark.key !== pulseKey) {
    const hit = (!mark.full && v >= 1) || (!!pulseKey && mark.key !== pulseKey);
    setMark({ full: v >= 1, key: pulseKey, halo: mark.halo + (hit ? 1 : 0) });
  }
  const halo = reduced ? 0 : mark.halo;
  useEffect(() => {
    prog.set(reduced ? shown : withTiming(shown, { duration: 400, easing: EASE_OUT }));
  }, [shown, reduced, prog]);
  const pulse = () => {
    if (reduced) return;
    scale.set(
      withSequence(
        withTiming(1.08, { duration: 140, easing: EASE_OUT }),
        withTiming(1, { duration: 260, easing: EASE_OUT }),
      ),
    );
  };
  useEffect(() => {
    if (prev.current < 1 && v >= 1) pulse();
    prev.current = v;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);
  useEffect(() => {
    if (pulseKey) pulse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pulseKey]);
  const arc = useAnimatedProps(() => ({ strokeDashoffset: LEN * (1 - prog.get()) }));
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Animated.View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
      style={[styles.ring, { width: size, height: size }, pop]}
    >
      {halo > 0 ? (
        <Animated.View
          key={halo}
          pointerEvents="none"
          style={[styles.halo, { borderColor: c.teum, borderRadius: size / 2 }, haloOut]}
        />
      ) : null}
      <Svg width={size} height={size} viewBox="0 0 56 56" style={StyleSheet.absoluteFill}>
        <Circle cx={28} cy={28} r={R} fill="none" stroke={c.soft} strokeWidth={6} />
        <AnimatedCircle
          cx={28}
          cy={28}
          r={R}
          fill="none"
          stroke={c.teum}
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={`${LEN} ${LEN}`}
          animatedProps={arc}
          opacity={v > 0 ? 1 : 0}
          transform="rotate(-90 28 28)"
        />
      </Svg>
      {pct && pctShort(ratio) ? (
        <Text kind="xs" num style={styles.pct}>
          {pctShort(ratio)}
        </Text>
      ) : null}
    </Animated.View>
  );
}

export function Hero({
  ratio,
  cap,
  big,
  tail,
  sub,
  pct = true,
  pulseKey,
}: {
  pct?: boolean; // 링 가운데 % — 큰 숫자가 이미 %면 끔
  pulseKey?: number; // 바뀔 때마다 링이 한 번 튐(목표 달성 등)
  ratio: number;
  cap: string;
  big?: string | null;
  tail?: string; // 큰 숫자 뒤 작은 회색 글자(' 남음' 같은)
  sub?: ReactNode;
}) {
  const reduced = useReducedMotion();
  const [firstBig] = useState(big); // 처음 그린 숫자는 그대로(바뀐 뒤부터 움직임)
  return (
    <View style={styles.top}>
      <Ring ratio={ratio} pct={pct} pulseKey={pulseKey} />
      <View style={styles.text}>
        <Text kind="sub" color="teum" style={styles.cap} accessibilityRole="header" numberOfLines={1}>
          {cap}
        </Text>
        {/* 큰 숫자가 바뀌면(기록 · 분이 지남) 살짝 올라오며 바뀜(11-13). 처음 그릴 때는 그대로 */}
        {big ? (
          <Animated.View key={big} style={reduced || big === firstBig ? null : tickIn}>
            <Text kind="display" num numberOfLines={1}>
              {big}
              {tail ? (
                <Text kind="row" color="inkSub">
                  {tail}
                </Text>
              ) : null}
            </Text>
          </Animated.View>
        ) : null}
        {typeof sub === 'string' ? (
          <Text kind="sub" color="inkSub" num>
            {sub}
          </Text>
        ) : (
          sub
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderWidth: 2 },
  pct: { fontWeight: '700' },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.l },
  text: { flex: 1, minWidth: 0, gap: 2 },
  cap: { fontWeight: '600' },
});
