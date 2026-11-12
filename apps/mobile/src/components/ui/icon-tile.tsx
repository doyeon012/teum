import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { type IconKey } from '@/lib/challenge-icon';
import { usePalette } from '@/lib/use-palette';

// 아이콘 타일(#151) — 회색 네모 + 글자색 선 아이콘(viewBox 20). 이모지 대신. 홈 · 챌린지 · 그룹 · 설정이 같은 세트.
// 한 화면 색은 배경 · 글자 · 포인트 셋만(11-12 도연) — 아이콘마다 색을 쓰지 않는다.
const PATHS: Record<IconKey, (string | [number, number, number])[]> = {
  run: ['M2.5 10h3l1.8-4 3 8 2-5.5 1.2 1.5h4'],
  read: [
    'M10 5.5c-1.6-1.2-3.8-1.6-6-1.3v10.6c2.2-.3 4.4.1 6 1.3 1.6-1.2 3.8-1.6 6-1.3V4.2c-2.2-.3-4.4.1-6 1.3zM10 5.5v10.6',
  ],
  globe: [
    [10, 10, 6.5],
    'M3.5 10h13M10 3.5c1.8 1.8 2.6 4 2.6 6.5s-.8 4.7-2.6 6.5c-1.8-1.8-2.6-4-2.6-6.5s.8-4.7 2.6-6.5z',
  ],
  code: ['M7 6.5 3.5 10 7 13.5M13 6.5l3.5 3.5-3.5 3.5M11 5l-2 10'],
  leaf: ['M15.5 4.5c-6 0-10 3.5-10 9 0 .7.1 1.3.3 2 5.7-.3 9.7-4.6 9.7-11zM5.8 15.5c1.6-3 3.7-5 6.7-6.5'],
  music: ['M8 14.5V5l8-1.5v9.5', [6, 14.5, 2], [14, 13, 2]],
  pen: ['M4 16l1-3.5 8.5-8.5 2.5 2.5L7.5 15 4 16zM12 5.5l2.5 2.5'],
  heart: ['M10 16s-5.5-3.3-5.5-7.3A3 3 0 0 1 10 6.6a3 3 0 0 1 5.5 2.1c0 4-5.5 7.3-5.5 7.3z'],
  moon: ['M15.5 12.3A6 6 0 0 1 7.7 4.5a6 6 0 1 0 7.8 7.8z'],
  star: ['M10 3.5l1.9 4 4.3.5-3.2 3 .9 4.3L10 13.2l-3.9 2.1.9-4.3-3.2-3 4.3-.5z'],
  person: [[10, 7, 3], 'M4.5 16.5c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5'],
  calendar: ['M3.5 6.5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2zM3.5 8.5h13M7 3v3M13 3v3'],
  tag: ['M3.5 10.2V4.5a1 1 0 0 1 1-1h5.7l6.3 6.3-6.7 6.7z', [7.2, 7.2, 1.1]],
  bell: ['M5.5 13.5V9a4.5 4.5 0 0 1 9 0v4.5l1.3 1.5H4.2zM8.3 17h3.4'],
  palette: [
    'M10 3.5a6.5 6.5 0 1 0 0 13c1 0 1.4-.7 1.1-1.5-.4-1 .2-2 1.3-2h1.6a2.5 2.5 0 0 0 2.5-2.5c0-3.9-2.9-7-6.5-7z',
    [6.8, 9, 0.9],
    [9.5, 6.5, 0.9],
    [12.8, 7.6, 0.9],
  ],
  chat: ['M4 5.5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-3.5 3v-3H6a2 2 0 0 1-2-2z'],
  wrench: [
    'M12.6 3.6a3.6 3.6 0 0 0-4.4 4.6L3.8 12.6a1.6 1.6 0 0 0 2.3 2.3l4.4-4.4a3.6 3.6 0 0 0 4.6-4.4l-2.1 2.1-2-.5-.5-2z',
  ],
  link: [
    'M8.5 11.5a3 3 0 0 0 4.2 0l2.3-2.3a3 3 0 0 0-4.2-4.2l-1 1M11.5 8.5a3 3 0 0 0-4.2 0L5 10.8a3 3 0 0 0 4.2 4.2l1-1',
  ],
};

export function IconTile({ icon, size = 30 }: { icon: IconKey; size?: number }) {
  const c = usePalette();
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        backgroundColor: c.soft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg
        width={size * 0.62}
        height={size * 0.62}
        viewBox="0 0 20 20"
        fill="none"
        stroke={c.ink}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {PATHS[icon].map((p, i) =>
          typeof p === 'string' ? <Path key={i} d={p} /> : <Circle key={i} cx={p[0]} cy={p[1]} r={p[2]} />,
        )}
      </Svg>
    </View>
  );
}
