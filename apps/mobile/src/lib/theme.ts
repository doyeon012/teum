// docs/UI방향.md 의 토큰을 그대로 옮긴 것. 값을 바꾸면 문서부터 고친다.
export const colors = {
  light: {
    bg: '#F2F4F6',
    surface: '#FFFFFF',
    ink: '#191F28',
    inkSub: '#6B7684',
    line: '#E5E8EB',
    accent: '#3D5BD9',
    onAccent: '#FFFFFF',
    soft: '#EEF1FD',
    ok: '#2E9E5B',
    track: '#DDE1E6', // 진행 바 트랙 · 칩 테두리 (line 은 1.2:1 이라 0% 바가 안 보임, 10-21)
    toastBg: '#191F28',
    toastInk: '#FFFFFF',
    cardBorder: 'transparent', // 다크에서만 1px
  },
  dark: {
    bg: '#17171C',
    surface: '#222228',
    ink: '#F2F3F5',
    inkSub: '#9EA3AD',
    line: '#33353B',
    accent: '#8FA2FF',
    onAccent: '#17171C',
    soft: '#262B45',
    ok: '#5CC98A',
    track: '#3A3D45',
    toastBg: '#F2F3F5',
    toastInk: '#17171C',
    cardBorder: '#33353B',
  },
} as const;

export type Palette = { [K in keyof (typeof colors)['light']]: string };

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export const radius = { s: 8, m: 12, l: 20, pill: 999 } as const;
export const fontSize = { xs: 12, s: 13, body: 15, m: 17, l: 20, xl: 24, hero: 32 } as const;

// 글자 변형 (UI방향 10-21). 숫자는 tabular.
export const text = {
  hero: { fontSize: 32, fontWeight: '800' as const, lineHeight: 38 },
  title: { fontSize: 24, fontWeight: '800' as const, lineHeight: 31 },
  title2: { fontSize: 20, fontWeight: '700' as const, lineHeight: 26 },
  body2: { fontSize: 17, fontWeight: '600' as const, lineHeight: 25 },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
  strong: { fontSize: 15, fontWeight: '700' as const, lineHeight: 22 },
  sub: { fontSize: 13, fontWeight: '400' as const, lineHeight: 19 },
  xs: { fontSize: 12, fontWeight: '400' as const, lineHeight: 17 },
} as const;
export type TextKind = keyof typeof text;

// 모션 (UI방향 "모션·터치 규칙")
export const motion = { press: 160, fast: 160, sheet: 260, pressScale: 0.97 } as const;
