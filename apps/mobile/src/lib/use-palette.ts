import { useMemo } from 'react';

import { colors, TEUM_COLORS, type Palette } from './theme';
import { useTheme } from './theme-context';

// 설정(18번)의 자동/라이트/다크 + 기기 설정 → 색 토큰 한 벌 (theme-context). 틈 색(#131)은 teum·ok 만 바꾼다.
export function usePalette(): Palette {
  const { scheme, color } = useTheme();
  return useMemo(() => {
    const pick = TEUM_COLORS.find((c) => c.key === color) ?? TEUM_COLORS[0];
    return { ...colors[scheme], teum: pick[scheme], ok: pick[scheme] };
  }, [scheme, color]);
}
