import { Platform, Text as RNText, type TextProps as RNTextProps, StyleSheet } from 'react-native';

import { text, type TextKind, WEB_FONT } from '@/lib/theme';
import { useLook, usePalette } from '@/lib/use-palette';

type Props = RNTextProps & {
  kind?: TextKind;
  color?: 'ink' | 'inkSub' | 'accent' | 'ok' | 'teum' | 'onAccent' | 'toastInk' | 'danger';
  num?: boolean;
};

// 글자 7변형 (UI방향). 한국어 줄바꿈·확대 1.3배 제한을 기본값으로 — 화면 30개에서 제각각 깨지지 않게.
export function Text({ kind = 'body', color = 'ink', num, style, ...rest }: Props) {
  const c = usePalette();
  const k = useLook(); // 글자 · 모서리 · 간격(#156)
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
        k.font !== 1 && {
          fontSize: text[kind].fontSize * k.font,
          lineHeight: Math.round(text[kind].lineHeight * k.font),
        },
        num && styles.num,
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({ num: { fontVariant: ['tabular-nums'] } });
const webFont = Platform.OS === 'web' ? { fontFamily: WEB_FONT } : null;
