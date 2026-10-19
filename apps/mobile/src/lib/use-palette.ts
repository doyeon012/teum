import { useColorScheme } from 'react-native';

import { colors, type Palette } from './theme';

// 설정(18번)의 자동/라이트/다크 저장은 #23에서. 지금은 기기 설정만 따른다.
export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? colors.dark : colors.light;
}
