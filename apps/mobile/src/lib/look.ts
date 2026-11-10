// 화면 스타일(#156, 시안 v2 화면 시트) — 색 토큰을 덮어쓰는 묶음 + 글자 · 모서리 · 간격 배수. 키트가 읽어서 화면 코드는 그대로.
// 순수 함수만(테스트용) — 팔레트는 인자로 받는다.
export type LookStyle = 'std' | 'soft' | 'bold' | 'paper' | 'night' | 'mini';
export type Step = 0 | 1 | 2; // 작게 · 보통 · 크게

export const LOOK_STYLES: { key: LookStyle; label: string; desc: string }[] = [
  { key: 'std', label: '정석', desc: '깔끔 기본' },
  { key: 'soft', label: '말랑', desc: '크림 · 둥글게' },
  { key: 'bold', label: '또렷', desc: '굵은 테두리' },
  { key: 'paper', label: '종이', desc: '따뜻한 미색' },
  { key: 'night', label: '밤', desc: '늘 어둡게' },
  { key: 'mini', label: '미니멀', desc: '카드 없이 선만' },
];

type Pal = Record<string, string>;

// 종이는 늘 라이트, 밤은 늘 다크(시안 color-scheme)
export function forcedScheme(style: LookStyle): 'light' | 'dark' | null {
  return style === 'paper' ? 'light' : style === 'night' ? 'dark' : null;
}

export function lookPalette<P extends Pal>(base: P, style: LookStyle, scheme: 'light' | 'dark'): P {
  const dark = scheme === 'dark';
  switch (style) {
    case 'soft':
      return dark ? base : { ...base, bg: '#FFF6EE', soft: '#FBE9DA', line: '#F1DCCB', track: '#F1DCCB' };
    case 'bold':
      return dark
        ? { ...base, cardBorder: base.ink }
        : {
            ...base,
            bg: '#FFFFFF',
            soft: '#EDEDED',
            line: '#D6D6D6',
            inkSub: '#555555',
            track: '#D6D6D6',
            cardBorder: base.ink,
          };
    case 'paper':
      return {
        ...base,
        bg: '#F6F1E7',
        surface: '#FFFDF8',
        soft: '#EEE6D6',
        line: '#E4D9C4',
        track: '#E4D9C4',
        ink: '#2B2620',
        inkSub: '#857A69',
        accent: '#2B2620',
      };
    case 'night':
      return {
        ...base,
        bg: '#0E1116',
        surface: '#181C23',
        soft: '#252A33',
        line: '#2A303A',
        track: '#2A303A',
        ink: '#EEF1F5',
        inkSub: '#8E97A5',
        accent: '#EEF1F5',
        onAccent: '#0E1116',
      };
    case 'mini':
      return { ...base, bg: base.surface, cardBorder: base.line };
    default:
      return base;
  }
}

// 키트가 쓰는 배수 · 값. 말랑은 모서리를 한 단계 더 둥글게(보통일 때)
export function lookScale(style: LookStyle, size: Step, round: Step, density: Step) {
  const r = style === 'soft' && round === 1 ? 2 : round;
  return {
    font: [0.92, 1, 1.1][size],
    radiusCard: [6, 12, 22][r],
    radiusCtl: [6, 8, 16][r], // 버튼 · 칩
    pad: [10, 14, 18][density], // 카드 안쪽
    rowMin: [44, 52, 60][density], // 목록 줄 높이
    gap: [8, 10, 16][density], // 탭 화면 칸 사이(#161)
    gutter: [12, 14, 16][density], // 탭 화면 양옆(#161)
    border: style === 'bold' ? 1.5 : 1,
  };
}
export type LookScale = ReturnType<typeof lookScale>;
