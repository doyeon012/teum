import { Platform, Text as RNText, type TextProps as RNTextProps, StyleSheet, type TextStyle } from 'react-native';

import { text, type TextKind, WEB_FONT } from '@/lib/theme';
import { useLook, usePalette } from '@/lib/use-palette';

type Props = RNTextProps & {
  kind?: TextKind;
  color?: 'ink' | 'inkSub' | 'accent' | 'ok' | 'teum' | 'onAccent' | 'toastInk' | 'danger';
  num?: boolean;
};

// 글자 7변형 (UI방향). 한국어 줄바꿈·확대 1.3배 제한을 기본값으로 — 화면 30개에서 제각각 깨지지 않게.
// 설정 › 화면(#156 · #161): 글자 배수는 화면이 style 로 직접 정한 크기에도 곱한다(홈 큰 숫자 등). 말랑이면 둥근 글씨(Jua).
export function Text({ kind = 'body', color = 'ink', num, style, ...rest }: Props) {
  const c = usePalette();
  const k = useLook();
  const own = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const size = own.fontSize ?? text[kind].fontSize;
  const line = own.lineHeight ?? text[kind].lineHeight;
  return (
    <RNText
      maxFontSizeMultiplier={1.3}
      lineBreakStrategyIOS="hangul-word"
      textBreakStrategy="balanced"
      {...rest}
      style={[
        text[kind],
        webFont,
        { color: c[color] },
        num && styles.num,
        style,
        k.font !== 1 && { fontSize: size * k.font, lineHeight: Math.round(line * k.font) },
        k.family && { fontFamily: k.family },
      ]}
    />
  );
}

const styles = StyleSheet.create({ num: { fontVariant: ['tabular-nums'] } });
const webFont = Platform.OS === 'web' ? { fontFamily: WEB_FONT } : null;
