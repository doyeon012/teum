// 가벼운 움직임 모음(11-13 도연 '모바일이 심심해') — transform · opacity · 바 width 만, 300ms 안, 줄인 움직임 설정이면 끔.
// 바뀔 때만 움직인다(처음 그릴 때는 그대로) — 자주 보는 화면이 매번 출렁이지 않게. 화면 전환 · 탭 전환은 손대지 않음.
// 나타남은 Reanimated CSS 애니메이션(animationName) — layout 애니메이션(entering)은 웹에서 칸을 position: absolute 로 띄워 겹쳤다(11-15).
import { cubicBezier, useReducedMotion } from 'react-native-reanimated';

export const EASE_OUT_CSS = cubicBezier(0.23, 1, 0.32, 1);

// 진행 바 — 기록하면 늘어난 만큼 400ms 동안 차오름(Animated.View 에만 붙는다)
export function useFillMotion() {
  const reduced = useReducedMotion();
  return reduced
    ? null
    : ({ transitionProperty: 'width', transitionDuration: 400, transitionTimingFunction: EASE_OUT_CSS } as const);
}

const up = (px: number) => ({
  from: { opacity: 0, transform: [{ translateY: px }] },
  to: { opacity: 1, transform: [{ translateY: 0 }] },
});
const UP6 = up(6);
const UP10 = up(10);

// 숫자가 바뀌면 아래에서 6px 올라오며 나타남(홈 '지금 틈' 큰 숫자 등) — key 로 다시 그릴 때만 붙인다
export const tickIn = {
  animationName: UP6,
  animationDuration: 220,
  animationTimingFunction: EASE_OUT_CSS,
} as const;

// 홈 첫 화면 — 칸이 위에서부터 차례로(앱을 열 때 한 번). 기다리는 동안은 안 보이게(backwards)
const RISE = [0, 1, 2].map(
  (i) =>
    ({
      animationName: UP10,
      animationDuration: 260,
      animationDelay: i * 50,
      animationTimingFunction: EASE_OUT_CSS,
      animationFillMode: 'backwards',
    }) as const,
);
// 목표 달성 축하(11-16 도연 '소박하게') — 링 둘레에서 테두리 하나가 퍼지며 사라진다. 한 번, 600ms
export const haloOut = {
  animationName: { from: { opacity: 0.5, transform: [{ scale: 1 }] }, to: { opacity: 0, transform: [{ scale: 1.55 }] } },
  animationDuration: 600,
  animationTimingFunction: EASE_OUT_CSS,
  animationFillMode: 'forwards',
} as const;

// 기다림 · 진행 중 — 천천히 숨쉬듯(스켈레톤 · 켜진 타이머 점). 줄인 움직임이면 쓰는 쪽이 안 붙인다
export const breathe = {
  animationName: { from: { opacity: 1 }, to: { opacity: 0.45 } },
  animationDuration: 900,
  animationIterationCount: 'infinite',
  animationDirection: 'alternate',
  animationTimingFunction: 'ease-in-out',
} as const;

export const riseIn = (i: number) => RISE[Math.min(i, RISE.length - 1)];
