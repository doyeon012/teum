// 이번 주 친구 리그(#153) — 머리는 다른 탭과 같은 ui/Hero(링 = 내 채움 · 큰 숫자 = 내 순위 · D-day는 윗줄, 11-12 톤 통일) · 상위 3명 금은동 보드.
// 그룹 탭(친구 = 지금 같은 그룹 사람 전부)과 그룹 화면(그 그룹 안)이 같은 부품. 숫자는 GET /rankings 그대로(계산은 서버 rank.ts).
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CheerRow } from '@/components/cheer-row';
import { Button, Card, Hero, Pressable, Text } from '@/components/ui';
import { type Ranking } from '@/lib/api';
import { dday, gapPtMinutes, nextTarget, nobodyFilled, ratePct } from '@/lib/ranking';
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

// 지난주보다 오르내린 계단 — 변동이 없으면 아무것도 안 그린다(11-18 도연 "'–' 이거 꼭 필요하니?")
function Change({ n }: { n: number | null | undefined }) {
  const c = usePalette();
  if (!n) return null;
  const up = n > 0;
  return (
    <Text kind="xs" num style={[styles.bd, { color: up ? c.teum : c.inkSub }]}>
      {up ? `▲${n}` : `▼${-n}`}
    </Text>
  );
}

// 순위에 없는 사람까지 센 사람 수 — 3명 그룹이 '혼자'로 보이지 않게(11-17 #165)
export const peopleOf = (data: Ranking) =>
  data.total + (data.unranked ?? []).length + (data.me.rank !== null && !data.me.hidden ? 0 : 1);

// 순위 줄 — 리그 카드(상위 3명) · 그룹 화면 순위 칸 · 순위 화면(전원)이 같이 쓴다.
// 1위만 포인트색 동그라미(금은동 대신, 색 셋 규칙). 순위 없는 사람(이번 주 앱을 안 열었거나 쉼)은 맨 아래 회색 '기록 없음'.
// cheer 면 남의 줄을 누르면 아래에 응원 이모지 4개가 펼쳐진다(사람에게, #124).
export function LeagueRows({ data, all, cheer }: { data: Ranking; all?: boolean; cheer?: boolean }) {
  const c = usePalette();
  const [open, setOpen] = useState<string | null>(null);
  const top = all ? data.items : data.items.slice(0, 3);
  const unranked = data.unranked ?? [];
  const rest = all ? unranked : unranked.slice(0, Math.max(0, 3 - top.length));
  const nobody = nobodyFilled(data.items); // 모두 1% 미만이면 순위 숫자 대신 빈칸(#165)
  return (
    <View>
      {top.map((x) => {
        const medal = !nobody && x.rank === 1 ? c.teum : null;
        const can = cheer && !x.isMe;
        const label = `${nobody ? '' : `${x.rank}위 `}${x.nickname}${x.isMe ? '(나)' : ''} ${ratePct(x.rate)}${x.rankChange ? `, 지난주보다 ${Math.abs(x.rankChange)}계단 ${x.rankChange > 0 ? '올라감' : '내려감'}` : ''}${can ? ', 눌러서 응원' : ''}`;
        const body = (
          <>
            {nobody ? null : (
              <View style={[styles.rkb, medal ? { backgroundColor: medal } : null]}>
                <Text kind="xs" num style={[styles.rkText, { color: medal ? c.onAccent : c.inkSub }]}>
                  {x.rank}
                </Text>
              </View>
            )}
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
          </>
        );
        return (
          <View key={x.userId}>
            {can ? (
              <Pressable
                onPress={() => setOpen(open === x.userId ? null : x.userId)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open === x.userId }}
                accessibilityLabel={label}
                style={styles.brow}
              >
                {body}
              </Pressable>
            ) : (
              <View
                style={[styles.brow, x.isMe && { backgroundColor: soft(c.teum) }]}
                accessible
                accessibilityLabel={label}
              >
                {body}
              </View>
            )}
            {can && open === x.userId ? (
              <View style={styles.cheer}>
                <CheerRow toUserId={x.userId} nickname={x.nickname} sentToday={[]} />
              </View>
            ) : null}
          </View>
        );
      })}
      {rest.map((x) => (
        <View key={x.userId} style={styles.brow} accessible accessibilityLabel={`${x.nickname}, 이번 주 기록 없음`}>
          {nobody ? null : <View style={styles.rkb} />}
          <Avatar name={x.nickname} size={30} />
          <Text kind="row" color="inkSub" numberOfLines={1} style={styles.bn}>
            {x.nickname}
          </Text>
          <Text kind="xs" color="inkSub">
            기록 없음
          </Text>
        </View>
      ))}
    </View>
  );
}

// all = 그룹 화면 — 상위 3명 대신 전원(11-13 시안 4)
export function LeagueCard({
  data,
  title,
  allHref,
  all,
  cheer,
  cap,
  onInvite,
}: {
  data: Ranking;
  title: string;
  allHref?: string;
  all?: boolean;
  cheer?: boolean; // 남의 줄을 누르면 응원(순위 화면 · 그룹 화면)
  cap?: string; // 윗줄 글자를 통째로(이번 달 누적 — D-day 없음)
  onInvite?: () => void; // 혼자일 때 '친구 초대'(그룹 탭)
}) {
  const [now] = useState(() => Date.now());
  const people = peopleOf(data);
  const alone = people < 2;
  const next = nextTarget(data.items, data.me);
  const nobody = nobodyFilled(data.items); // 모두 1% 미만이면 순위 · 메달 대신 안내(#165)
  const me = data.me;
  const ranked = data.total >= 2 && !nobody && me.rank !== null;
  const nextMin = next ? gapPtMinutes(next.gapPt, me.gapMinutes) : null;
  return (
    <Card style={styles.card}>
      {/* 머리 = 홈 · 이번 주 · 챌린지와 같은 Hero(11-12 도연 '네 탭 통일') — 링 = 내 채움, 큰 숫자 = 내 순위(혼자거나 순위 없으면 내 %) */}
      <Hero
        ratio={me.rate ?? 0}
        pct={me.resting || ranked}
        cap={cap ?? `${title} · ${dday(data.weekStart, kstToday(now))}`}
        big={me.resting ? '쉬는 중' : ranked ? `${me.rank}위` : ratePct(me.rate ?? 0)}
        tail={!me.resting && ranked ? ` / ${data.total}명` : ''}
        sub={
          me.resting
            ? '순위 제외'
            : alone
              ? '혼자'
              : next
                ? `${next.rank}위 ${next.nickname}까지 ${next.gapPt}%p${nextMin ? ` · 약 ${minutesKo(nextMin)}` : ''}`
                : ranked
                  ? `틈 ${minutesKo(me.gapMinutes)} 중 ${minutesKo(me.filledMinutes)}`
                  : nobody === 'none'
                    ? '기록 없음'
                    : nobody
                      ? '모두 1% 미만'
                      : `${people}명`
        }
      />

      {/* 혼자면 머리 + 다음 할 일 버튼 하나(11-16 검수 — 빈 링만 있고 할 일이 안 보였음). 안내 문장은 없음 */}
      {alone ? (
        onInvite ? (
          <Button kind="secondary" onPress={onInvite}>
            친구 초대
          </Button>
        ) : null
      ) : (
        <>
          <LeagueRows data={data} all={all} cheer={cheer} />
          {allHref && !all ? (
            <Pressable
              onPress={() => router.push(allHref as never)}
              accessibilityRole="button"
              hitSlop={6}
              style={styles.all}
            >
              <Text kind="sub" color="inkSub">
                {`전체 ${people}명 보기 ›`}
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
  meText: { fontSize: 12, lineHeight: 16, fontWeight: '800' },
  bbar: { height: 3, borderRadius: 2, overflow: 'hidden' },
  bfill: { height: '100%' },
  bd: { width: 28, textAlign: 'right', fontWeight: '700', fontSize: 12 },
  bp: { minWidth: 44, textAlign: 'right', fontWeight: '800' },
  all: { alignSelf: 'center', minHeight: 32, justifyContent: 'center' },
  cheer: { paddingLeft: 74, paddingBottom: space.s },
});
