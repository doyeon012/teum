// docs/UI방향.md 의 토큰을 그대로 옮긴 것. 값을 바꾸면 문서부터 고친다.
// (11-07 #131) 검정·회색 + 틈만 초록 — 버튼·칩·링크는 글자색(accent = ink), 색은 '채운 틈'(진행 바 · 비는 시간 띠 · 요일 막대 · 기록)에만(teum).
export const colors = {
  light: {
    bg: '#F4F4F2',
    surface: '#FFFFFF',
    ink: '#111111',
    inkSub: '#767676', // 흰 바탕 4.5:1
    line: '#E6E6E3',
    accent: '#111111',
    onAccent: '#FFFFFF',
    soft: '#F0F0EE',
    ok: '#2A8253',
    teum: '#2A8253', // 흰 바탕 4.8:1 — 작은 글자도 4.5 넘게(11-12, 전 #2F8F5B 는 4.0)
    track: '#E3E3E0', // 진행 바 트랙 · 칩 테두리
    toastBg: '#111111',
    toastInk: '#FFFFFF',
    cardBorder: 'transparent',
    danger: '#C62828', // 되돌릴 수 없는 버튼 글자에만(UI방향 v2 #145) — 진행·순위엔 안 씀
  },
  dark: {
    bg: '#111111',
    surface: '#1C1C1C',
    ink: '#F2F2F2',
    inkSub: '#9A9A9A',
    line: '#2A2A2A',
    accent: '#F2F2F2',
    onAccent: '#111111',
    soft: '#262626',
    ok: '#5CC98A',
    teum: '#5CC98A',
    track: '#2E2E2E',
    toastBg: '#F2F2F2',
    toastInk: '#111111',
    cardBorder: 'transparent', // 테두리 없이 면 밝기로만(토스식)
    danger: '#FF8A80',
  },
} as const;

// 틈 색(#131, 11-07 도연 "각자 고를 수 있게") — 설정 › 화면에서 고르고 이 기기에만 저장. 채운 틈(teum)·다 채움(ok)에만 쓰인다.
// 라이트 값은 흰 바탕에서 작은 글자('틈의 8%')로도 읽히게 어둡게 골랐다.
export type TeumColor = 'green' | 'blue' | 'orange' | 'purple' | 'pink' | 'gray';
export const TEUM_COLORS: { key: TeumColor; label: string; light: string; dark: string }[] = [
  { key: 'green', label: '초록', light: '#2A8253', dark: '#5CC98A' },
  { key: 'blue', label: '파랑', light: '#2563C9', dark: '#6EA0FF' },
  { key: 'orange', label: '주황', light: '#C25E0C', dark: '#F2A25C' },
  { key: 'purple', label: '보라', light: '#6F45C9', dark: '#B095FF' },
  { key: 'pink', label: '분홍', light: '#C93A6E', dark: '#FF8FB5' },
  { key: 'gray', label: '회색', light: '#5E5E5E', dark: '#BDBDBD' },
];

// 아이콘 타일 색(#151, UI방향 v2 '아이콘') — 아이폰 설정식 색 네모 + 흰 선. 색은 타일에만(진행 · 채움은 teum 하나). 라이트 · 다크 같은 값.
export const ICON_COLORS = {
  run: '#FF3B30',
  read: '#FF9500',
  globe: '#007AFF',
  code: '#5E5CE6',
  leaf: '#34C759',
  music: '#FF2D55',
  pen: '#AF52DE',
  heart: '#FF6482',
  moon: '#5856D6', // 옅은 타일 위 선이라 다크에서도 보이게(11-12)
  star: '#8E8E93',
  // 설정 줄(#155) — 유형 남색 · 시간표 빨강 · 카테고리 주황 · 알림 분홍 · 화면 파랑 · 문의 초록 · 관리자 회색
  person: '#5E5CE6',
  calendar: '#FF3B30',
  tag: '#FF9500',
  bell: '#FF2D55',
  palette: '#007AFF',
  chat: '#34C759',
  wrench: '#8E8E93',
  link: '#5AC8FA',
} as const;

// 리그(#153, 시안 v2 그룹) — 메달 금 · 은 · 동, 트로피 · D-day 배지, 사람마다 파스텔 아바타. 색은 이 자리에만(진행 바는 teum).
export const LEAGUE = {
  medal: ['#F5B400', '#AEB7C4', '#D08A4E'],
  trophy: '#F5A50B',
  ddayInk: '#B45309',
  ddayBg: '#FEF3C7',
  up: '#16A34A', // ▲ — ▼ 는 회색(빨강 안 씀)
  avatars: ['#BFE3CC', '#F5CFDD', '#CFDCF7', '#F9DDB8', '#DED2F5', '#F8D3C2', '#CDEBEA', '#E9E3C3'],
  avatarInk: '#1A1A1A',
} as const;

export type Palette = { [K in keyof (typeof colors)['light']]: string };

// 크기 한 단계 줄임(11-07 #131, 도연 "폰에서 다 크다 · 스크롤 최소") — 토스·큰 앱 기준: 제목 20 · 본문 14 · 카드 안쪽 14.
// 앱 폭 상한(#139) — 태블릿·PC 웹에서 끝까지 늘어나지 않게 폰 폭으로 가운데
export const APP_MAX_WIDTH = 560;

export const space = { xs: 4, s: 8, m: 10, l: 14, xl: 20, xxl: 28 } as const;
export const radius = { s: 6, m: 8, l: 12, pill: 999 } as const; // 덜 둥글게(#131): 카드 12 · 칩·버튼 8
export const fontSize = { xs: 12, s: 13, body: 14, m: 15, l: 17, xl: 20, hero: 28 } as const;

// 글꼴(#131): 웹은 Pretendard(public/fonts, 가변 굵기), 앱은 기기 기본(iOS SF·Apple SD 산돌고딕 / 안드로이드 Roboto·Noto) — 앱 빌드(#27) 때 같이 넣는다.
export const WEB_FONT =
  "'Pretendard Variable', Pretendard, -apple-system, BlinkMacSystemFont, system-ui, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";

// 글자 변형 (UI방향 10-21). 숫자는 tabular.
// 역할 고정(#139, 11-08 도연 "가독성 — 눈이 걸릴 데가 없음"): 크기 차이로 위계를 만든다.
//   핵심 숫자 hero 28(화면마다 하나) · 화면 제목 title 22 · 칸 제목 title2 17 · 목록 항목 이름 body2 16 · 본문·버튼 strong/body 15 · 보조 sub 13 · 각주·축 xs 12.
export const text = {
  hero: { fontSize: 28, fontWeight: '800' as const, lineHeight: 34 }, // 화면마다 하나 — 핵심 숫자
  // v2(#143) 글자 단계 26/17/15/14/13/12 — 옮긴 화면부터. display = 홈 '지금 틈' 하나, row = 줄 이름(14 굵게)
  display: { fontSize: 26, fontWeight: '800' as const, lineHeight: 31 },
  row: { fontSize: 14, fontWeight: '600' as const, lineHeight: 19 },
  title: { fontSize: 22, fontWeight: '700' as const, lineHeight: 29 }, // 화면 제목
  title2: { fontSize: 17, fontWeight: '700' as const, lineHeight: 23 }, // 칸 제목
  body2: { fontSize: 16, fontWeight: '600' as const, lineHeight: 22 }, // 목록 항목 이름
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 21 },
  strong: { fontSize: 15, fontWeight: '600' as const, lineHeight: 21 },
  sub: { fontSize: 13, fontWeight: '400' as const, lineHeight: 18 },
  xs: { fontSize: 12, fontWeight: '400' as const, lineHeight: 16 },
} as const;
export type TextKind = keyof typeof text;

// 모션 (UI방향 "모션·터치 규칙")
export const motion = { press: 160, fast: 160, sheet: 260, pressScale: 0.97 } as const;
