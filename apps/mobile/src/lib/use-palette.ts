import { useMemo } from 'react';

import { colors, TEUM_COLORS, type Palette } from './theme';
import { useTheme } from './theme-context';

// 설정(18번)의 자동/라이트/다크 + 기기 설정 → 색 토큰 한 벌 (theme-context). 틈 색(#131)은 teum·ok 만 바꾼다.
export function usePalette(): Palette {
  const { scheme, color, timeFmt } = useTheme(); // timeFmt 가 바뀌면 minutesKo 를 쓰는 화면도 다시 그려지게(#155)
  return useMemo(() => {
    const pick = TEUM_COLORS.find((c) => c.key === color) ?? TEUM_COLORS[0];
    return { ...colors[scheme], teum: pick[scheme], ok: pick[scheme] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheme, color, timeFmt]);
}
