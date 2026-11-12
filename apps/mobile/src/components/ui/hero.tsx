// 탭 맨 위 카드 머리(11-12 도연 '무드 톤 통일 — 어딘 크고 어딘 작고') — 홈 지금 틈 · 이번 주 · 챌린지가 같은 모양.
// 왼쪽 링 72(가운데 %) + 오른쪽 윗줄(강조색 작게) · 큰 숫자(display) · 아랫줄(회색).
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Text } from './text';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 채운 비율 글자 — 조금이라도 채웠으면 0% 대신 '1%'보다 작다고(#165 — 0% 를 보고 기록이 안 된 줄 앎)
export const pctShort = (ratio: number) => {
  const p = Math.floor(Math.min(1, Math.max(0, ratio)) * 100);
  return ratio > 0 && p === 0 ? '<1%' : `${p}%`;
};

export function Ring({ ratio, size = 72, pct = true }: { ratio: number; size?: number; pct?: boolean }) {
  const c = usePalette();
  const v = Math.max(0, Math.min(1, ratio));
  const r = 23;
  const len = 2 * Math.PI * r;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
      style={[styles.ring, { width: size, height: size }]}
    >
      <Svg width={size} height={size} viewBox="0 0 56 56" style={StyleSheet.absoluteFill}>
        <Circle cx={28} cy={28} r={r} fill="none" stroke={c.soft} strokeWidth={6} />
        {v > 0 ? (
          <Circle
            cx={28}
            cy={28}
            r={r}
            fill="none"
            stroke={c.teum}
            strokeWidth={6}
            strokeLinecap="round"
            strokeDasharray={`${len} ${len}`}
            strokeDashoffset={len * (1 - Math.max(v, 0.03))}
            transform="rotate(-90 28 28)"
          />
        ) : null}
      </Svg>
      {pct ? (
        <Text kind="xs" num style={styles.pct}>
          {pctShort(ratio)}
        </Text>
      ) : null}
    </View>
  );
}

export function Hero({
  ratio,
  cap,
  big,
  tail,
  sub,
  pct = true,
}: {
  pct?: boolean; // 링 가운데 % — 큰 숫자가 이미 %면 끔
  ratio: number;
  cap: string;
  big?: string | null;
  tail?: string; // 큰 숫자 뒤 작은 회색 글자(' 남음' 같은)
  sub?: ReactNode;
}) {
  return (
    <View style={styles.top}>
      <Ring ratio={ratio} pct={pct} />
      <View style={styles.text}>
        <Text kind="sub" color="teum" style={styles.cap} accessibilityRole="header" numberOfLines={1}>
          {cap}
        </Text>
        {big ? (
          <Text kind="display" num numberOfLines={1}>
            {big}
            {tail ? (
              <Text kind="row" color="inkSub">
                {tail}
              </Text>
            ) : null}
          </Text>
        ) : null}
        {typeof sub === 'string' ? (
          <Text kind="sub" color="inkSub" num>
            {sub}
          </Text>
        ) : (
          sub
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { alignItems: 'center', justifyContent: 'center' },
  pct: { fontWeight: '700' },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.l },
  text: { flex: 1, minWidth: 0, gap: 2 },
  cap: { fontWeight: '600' },
});
