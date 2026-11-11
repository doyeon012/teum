// 이번 주 친구 리그(#153, 시안 v2 그룹 탭) — 게임처럼: 트로피 · 마감 D-day · 내 자리(▲▼ · 앞 사람까지 %p 게이지) · 상위 3명 금은동 보드.
// 그룹 탭(친구 = 지금 같은 그룹 사람 전부)과 그룹 화면(그 그룹 안)이 같은 부품. 숫자는 GET /rankings 그대로(계산은 서버 rank.ts).
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Card, Pressable, Text } from '@/components/ui';
import { type Ranking } from '@/lib/api';
import { dday, nextTarget, nobodyFilled, ratePct } from '@/lib/ranking';
import { LEAGUE, radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

const soft = (hex: string, a = '26') => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}${a}` : hex);
const kstToday = (now: number) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);

// 사람마다 같은 파스텔(이름으로)
export function Avatar({ name, size = 28, ring }: { name: string; size?: number; ring?: string }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <View
      style={[
        styles.av,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: LEAGUE.avatars[h % LEAGUE.avatars.length],
        },
        ring ? { borderWidth: 2, borderColor: ring } : null,
      ]}
      accessible={false}
    >
      <Text kind="xs" style={[styles.avText, { color: LEAGUE.avatarInk, fontSize: size > 30 ? 13 : 12 }]}>
        {[...name][0] ?? '?'}
      </Text>
    </View>
  );
}

function Trophy() {
  return (
    <View style={[styles.trophy, { backgroundColor: LEAGUE.trophy }]}>
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Path
          fill="#fff"
          d="M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V17h3v3H8v-3h3v-2.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3zm0 4H6v1a2 2 0 0 0 1 1.7zm10 0v2.7A2 2 0 0 0 18 8V7z"
        />
      </Svg>
    </View>
  );
}

function Change({ n }: { n: number | null | undefined }) {
  const c = usePalette();
  const up = (n ?? 0) > 0;
  return (
    <Text kind="xs" num style={[styles.bd, { color: up ? LEAGUE.up : c.inkSub }]}>
      {n === null || n === undefined || n === 0 ? '–' : up ? `▲${n}` : `▼${-n}`}
    </Text>
  );
}

export function LeagueCard({ data, title, allHref }: { data: Ranking; title: string; allHref?: string }) {
  const c = usePalette();
  const [now] = useState(() => Date.now());
  const top = data.items.slice(0, 3);
  const next = nextTarget(data.items, data.me);
  const nobody = nobodyFilled(data.items); // 모두 1% 미만이면 순위 · 메달 대신 안내(#165)
  const me = data.me;
  return (
    <Card style={styles.card}>
      <View style={styles.league}>
        <Trophy />
        <View style={styles.grow}>
          <Text kind="strong" accessibilityRole="header">
            {title}
          </Text>
          <Text kind="xs" color="inkSub" num>
            {`${data.total}명 · 일요일 밤 마감`}
          </Text>
        </View>
        <View style={[styles.dday, { backgroundColor: LEAGUE.ddayBg }]}>
          <Text kind="xs" num style={[styles.ddayText, { color: LEAGUE.ddayInk }]}>
            {dday(data.weekStart, kstToday(now))}
          </Text>
        </View>
      </View>

      {data.total < 2 ? (
        <Text kind="sub" color="inkSub">
          같이 할 사람을 초대하면 순위가 생겨요
        </Text>
      ) : (
        <>
          {/* 내 자리 — 몇 위 · 지난주 대비 · 앞 사람까지 */}
          <View style={[styles.mystat, { backgroundColor: soft(c.teum) }]}>
            {me.resting ? (
              <Text kind="sub" color="teum" style={styles.b}>
                이번 주는 쉬어가는 중
              </Text>
            ) : nobody ? (
              <Text kind="sub" color="teum" style={styles.b}>
                {nobody === 'none'
                  ? '아직 아무도 안 채웠어요 · 먼저 채우면 1위'
                  : '다들 1% 미만이에요 · 먼저 1%를 넘기면 1위'}
              </Text>
            ) : me.rank === null ? (
              <Text kind="sub" color="inkSub">
                기록하면 순위에 들어가요
              </Text>
            ) : (
              <>
                <View style={styles.row}>
                  <Text kind="title2" color="teum" num style={styles.big}>
                    {`${me.rank}위`}
                  </Text>
                  {me.rankChange ? (
                    <Text kind="xs" color="teum" num style={styles.b}>
                      {me.rankChange > 0 ? `▲${me.rankChange}` : `▼${-me.rankChange}`}
                    </Text>
                  ) : null}
                  <Text kind="xs" color="inkSub" num style={styles.gapText} numberOfLines={1}>
                    {next ? `${next.rank}위 ${next.nickname}까지 ` : '1위예요 · 지키면 돼요'}
                    {next ? (
                      <Text kind="xs" num style={styles.b}>
                        {`${next.gapPt}%p`}
                      </Text>
                    ) : null}
                  </Text>
                </View>
                <View style={[styles.gauge, { backgroundColor: soft(c.teum, '2E') }]}>
                  <View
                    style={[styles.gaugeFill, { width: `${(next ? next.ratio : 1) * 100}%`, backgroundColor: c.teum }]}
                  />
                </View>
              </>
            )}
          </View>

          {/* 상위 3명 — 금은동 */}
          <View>
            {top.map((x) => {
              const medal = !nobody && x.rank <= 3 ? LEAGUE.medal[x.rank - 1] : null;
              return (
                <View
                  key={x.userId}
                  style={[styles.brow, x.isMe && { backgroundColor: soft(c.teum) }]}
                  accessible
                  accessibilityLabel={`${nobody ? '' : `${x.rank}위 `}${x.nickname}${x.isMe ? '(나)' : ''} ${ratePct(x.rate)}${x.rankChange ? `, 지난주보다 ${Math.abs(x.rankChange)}계단 ${x.rankChange > 0 ? '올라감' : '내려감'}` : ''}`}
                >
                  <View style={[styles.rkb, medal ? { backgroundColor: medal } : null]}>
                    <Text kind="xs" num style={[styles.rkText, { color: medal ? '#fff' : c.inkSub }]}>
                      {nobody ? '–' : x.rank}
                    </Text>
                  </View>
                  <Avatar name={x.nickname} size={30} />
                  <View style={styles.bn}>
                    <View style={styles.row}>
                      <Text kind="row" numberOfLines={1} style={styles.shrink}>
                        {x.nickname}
                      </Text>
                      {x.isMe ? (
                        <View style={[styles.meTag, { backgroundColor: c.teum }]}>
                          <Text kind="xs" style={styles.meText}>
                            나
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={[styles.bbar, { backgroundColor: c.soft }]}>
                      <View
                        style={[
                          styles.bfill,
                          { width: `${x.rate * 100}%`, backgroundColor: c.teum, opacity: x.isMe ? 1 : 0.5 },
                        ]}
                      />
                    </View>
                  </View>
                  <Change n={nobody ? null : x.rankChange} />
                  <Text kind="strong" num color={x.isMe ? 'teum' : 'ink'} style={styles.bp}>
                    {ratePct(x.rate)}
                  </Text>
                </View>
              );
            })}
          </View>
          {allHref ? (
            <Pressable
              onPress={() => router.push(allHref as never)}
              accessibilityRole="button"
              hitSlop={6}
              style={styles.all}
            >
              <Text kind="sub" color="inkSub">
                {`전체 ${data.total}명 보기 ›`}
              </Text>
            </Pressable>
          ) : null}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.m },
  league: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  trophy: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dday: { borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
  ddayText: { fontWeight: '800' },
  mystat: { borderRadius: 14, paddingVertical: space.m, paddingHorizontal: space.m, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  big: { fontSize: 22, lineHeight: 26, fontWeight: '800' },
  b: { fontWeight: '700' },
  gapText: { marginLeft: 'auto', flexShrink: 1 },
  gauge: { height: 6, borderRadius: 3, overflow: 'hidden' },
  gaugeFill: { height: '100%', borderRadius: 3 },
  brow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingVertical: space.s,
    paddingHorizontal: space.s,
    borderRadius: 12,
  },
  rkb: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  rkText: { fontWeight: '800' },
  av: { alignItems: 'center', justifyContent: 'center' },
  avText: { fontWeight: '700' },
  bn: { flex: 1, minWidth: 0, gap: 4 },
  meTag: { borderRadius: 5, paddingHorizontal: 5 },
  meText: { color: '#fff', fontSize: 11, lineHeight: 16, fontWeight: '800' },
  bbar: { height: 3, borderRadius: 2, overflow: 'hidden' },
  bfill: { height: '100%' },
  bd: { width: 28, textAlign: 'right', fontWeight: '700', fontSize: 11 },
  bp: { minWidth: 44, textAlign: 'right', fontWeight: '800' },
  all: { alignSelf: 'center', minHeight: 32, justifyContent: 'center' },
});
