import { useMemo } from 'react';

import { lookPalette } from './look';
import { colors, TEUM_COLORS, type Palette } from './theme';
import { useTheme } from './theme-context';

// 설정(18번)의 자동/라이트/다크 + 기기 설정 → 색 토큰 한 벌 (theme-context). 틈 색(#131)은 teum·ok 만 바꾼다.
export function usePalette(): Palette {
  const { scheme, color, timeFmt, look } = useTheme(); // timeFmt 가 바뀌면 minutesKo 를 쓰는 화면도 다시 그려지게(#155)
  return useMemo(() => {
    const pick = TEUM_COLORS.find((c) => c.key === color) ?? TEUM_COLORS[0];
    return lookPalette({ ...colors[scheme], teum: pick[scheme], ok: pick[scheme] }, look.style, scheme); // 스타일(#156)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheme, color, timeFmt, look.style]);
}

// 키트가 읽는 글자 · 모서리 · 간격 값(#156)
export function useLook() {
  return useTheme().scale;
}

// 화면이 직접 그린 흰 상자(카드 키트가 아닌 줄 · 버튼)도 카드와 같은 테두리(또렷 · 미니멀 · 다크)를 쓰게(#156)
export function useEdge() {
  const c = usePalette();
  const k = useTheme().scale;
  return { backgroundColor: c.surface, borderWidth: k.border, borderColor: c.cardBorder };
}
