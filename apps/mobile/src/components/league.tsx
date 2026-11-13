// 이번 주 친구 리그(#153) — 머리는 다른 탭과 같은 ui/Hero(링 = 내 채움 · 큰 숫자 = 내 순위 · D-day는 윗줄, 11-12 톤 통일) · 상위 3명 금은동 보드.
// 그룹 탭(친구 = 지금 같은 그룹 사람 전부)과 그룹 화면(그 그룹 안)이 같은 부품. 숫자는 GET /rankings 그대로(계산은 서버 rank.ts).
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card, Hero, Pressable, Text } from '@/components/ui';
import { type Ranking } from '@/lib/api';
import { dday, gapPtMinutes, nextTarget, nobodyFilled, ratePct, vsLastWeek } from '@/lib/ranking';
import { minutesKo } from '@/lib/time';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

const soft = (hex: string, a = '26') => (/^#[0-9a-f]{6}$/i.test(hex) ? `${hex}${a}` : hex);
const kstToday = (now: number) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);

// 사람 동그라미 — 회색 바탕 + 이름 첫 글자(색 셋 규칙, 11-12 — 파스텔 여러 색은 뺌)
export function Avatar({ name, size = 28, ring }: { name: string; size?: number; ring?: string }) {
  const c = usePalette();
  return (
    <View
      style={[
        styles.av,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: c.soft,
        },
        ring ? { borderWidth: 2, borderColor: ring } : null,
      ]}
      accessible={false}
    >
      <Text kind="xs" style={[styles.avText, { color: c.ink, fontSize: size > 30 ? 13 : 12 }]}>
        {[...name][0] ?? '?'}
      </Text>
    </View>
  );
}

function Change({ n }: { n: number | null | undefined }) {
  const c = usePalette();
  const up = (n ?? 0) > 0;
  return (
    <Text kind="xs" num style={[styles.bd, { color: up ? c.teum : c.inkSub }]}>
      {n === null || n === undefined || n === 0 ? '–' : up ? `▲${n}` : `▼${-n}`}
    </Text>
  );
}

// 혼자일 때(같이 순위에 잡히는 사람이 나뿐) — '지난주 나'와 겨루기(11-13 도연 '그룹에 재미요소 어디 갔어?' 시안 7).
// 링 = 이번 주 내 채움, 큰 숫자 = 지난주 같은 시각 대비 %p, 아래 두 줄(이번 주 · 지난주 이맘때).
function SelfLeague({ data, lastRate }: { data: Ranking; lastRate: number }) {
  const c = usePalette();
  const [now] = useState(() => Date.now());
  const me = data.me;
  const p = (r: number) => Math.floor(r * 100 + 1e-9);
  const diff = p(me.rate ?? 0) - p(lastRate);
  const name = data.items.find((x) => x.isMe)?.nickname ?? '나';
  const rows = [
    { key: 'now', label: '이번 주', rate: me.rate ?? 0, mine: true },
    { key: 'last', label: '지난주 이맘때', rate: lastRate, mine: false },
  ];
  return (
    <Card style={styles.card}>
      <Hero
        ratio={me.rate ?? 0}
        cap={`지난주 나와 · ${dday(data.weekStart, kstToday(now))}`}
        big={diff === 0 ? '같음' : `${diff > 0 ? '+' : '−'}${Math.abs(diff)}%p`}
        sub={`지난주 이맘때 ${ratePct(lastRate)}`}
      />
      <View>
        {rows.map((x) => (
          <View
            key={x.key}
            style={[styles.brow, x.mine ? { backgroundColor: soft(c.teum) } : { opacity: 0.6 }]}
            accessible
            accessibilityLabel={`${x.label} ${ratePct(x.rate)}`}
          >
            <Avatar name={name} size={30} />
            <View style={styles.bn}>
              <Text kind="row" numberOfLines={1}>
                {x.label}
              </Text>
              <View style={[styles.bbar, { backgroundColor: c.soft }]}>
                <View
                  style={[
                    styles.bfill,
                    { width: `${x.rate * 100}%`, backgroundColor: c.teum, opacity: x.mine ? 1 : 0.5 },
                  ]}
                />
              </View>
            </View>
            <Text kind="strong" num color={x.mine ? 'teum' : 'ink'} style={styles.bp}>
              {ratePct(x.rate)}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

// all = 그룹 화면 — 상위 3명 대신 전원(11-13 시안 4)
export function LeagueCard({
  data,
  title,
  allHref,
  all,
}: {
  data: Ranking;
  title: string;
  allHref?: string;
  all?: boolean;
}) {
  const c = usePalette();
  const [now] = useState(() => Date.now());
  const top = all ? data.items : data.items.slice(0, 3);
  const next = nextTarget(data.items, data.me);
  const nobody = nobodyFilled(data.items); // 모두 1% 미만이면 순위 · 메달 대신 안내(#165)
  const me = data.me;
  const ranked = data.total >= 2 && !nobody && me.rank !== null;
  const self = !me.resting && data.total < 2 ? vsLastWeek(me.filledMinutes, me.lastWeekSoFar) : null;
  if (self) return <SelfLeague data={data} lastRate={self.lastRate} />;
  const nextMin = next ? gapPtMinutes(next.gapPt, me.gapMinutes) : null;
  return (
    <Card style={styles.card}>
      {/* 머리 = 홈 · 이번 주 · 챌린지와 같은 Hero(11-12 도연 '네 탭 통일') — 링 = 내 채움, 큰 숫자 = 내 순위(혼자거나 순위 없으면 내 %) */}
      <Hero
        ratio={me.rate ?? 0}
        pct={me.resting || ranked}
        cap={`${title} · ${dday(data.weekStart, kstToday(now))}`}
        big={me.resting ? '쉬는 중' : ranked ? `${me.rank}위` : ratePct(me.rate ?? 0)}
        tail={!me.resting && ranked ? ` / ${data.total}명` : ''}
        sub={
          me.resting
            ? '이번 주는 순위에서 빠져요'
            : next
              ? `${next.rank}위 ${next.nickname}까지 ${next.gapPt}%p${nextMin ? ` · 약 ${minutesKo(nextMin)}` : ''}`
              : ranked
                ? `내 채움 ${ratePct(me.rate)}`
                : nobody === 'none'
                  ? '아직 아무도 기록 안 함'
                  : nobody
                    ? '모두 1% 미만'
                    : `${data.total}명`
        }
      />

      {/* 혼자면 머리만(11-12 도연 '초대하면 순위가 생겨요' 같은 안내는 뺌) */}
      {data.total < 2 ? null : (
        <>
          {/* 상위 3명 — 금은동 */}
          <View>
            {top.map((x) => {
              const medal = !nobody && x.rank === 1 ? c.teum : null; // 1위만 포인트색(금은동 대신, 색 셋 규칙)
              return (
                <View
                  key={x.userId}
                  style={[styles.brow, x.isMe && { backgroundColor: soft(c.teum) }]}
                  accessible
                  accessibilityLabel={`${nobody ? '' : `${x.rank}위 `}${x.nickname}${x.isMe ? '(나)' : ''} ${ratePct(x.rate)}${x.rankChange ? `, 지난주보다 ${Math.abs(x.rankChange)}계단 ${x.rankChange > 0 ? '올라감' : '내려감'}` : ''}`}
                >
                  <View style={[styles.rkb, medal ? { backgroundColor: medal } : null]}>
                    <Text kind="xs" num style={[styles.rkText, { color: medal ? c.onAccent : c.inkSub }]}>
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
                          <Text kind="xs" style={[styles.meText, { color: c.onAccent }]}>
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
          {allHref && !all ? (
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
  shrink: { flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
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
  meText: { fontSize: 11, lineHeight: 16, fontWeight: '800' },
  bbar: { height: 3, borderRadius: 2, overflow: 'hidden' },
  bfill: { height: '100%' },
  bd: { width: 28, textAlign: 'right', fontWeight: '700', fontSize: 11 },
  bp: { minWidth: 44, textAlign: 'right', fontWeight: '800' },
  all: { alignSelf: 'center', minHeight: 32, justifyContent: 'center' },
});
