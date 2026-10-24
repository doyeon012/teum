import { colors, type Palette } from './theme';
import { useTheme } from './theme-context';

// 설정(18번)의 자동/라이트/다크 + 기기 설정 → 색 토큰 한 벌 (theme-context).
export function usePalette(): Palette {
  return colors[useTheme().scheme];
}
