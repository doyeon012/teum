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
  },
} as const;

export type Palette = { [K in keyof (typeof colors)['light']]: string };

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export const radius = { s: 8, m: 12, l: 20, pill: 999 } as const;
export const fontSize = { xs: 12, s: 13, body: 15, m: 17, l: 20, xl: 24, hero: 32 } as const;
