// 8 내 챌린지 — 챌린지 탭(#151 시안 v2). 혼자든 그룹이든 '내 목표'는 여기, 남들 진행은 그룹 탭.
// 머리('이번 주 X 정함 · 틈 Y' · + 추가) → 요약 카드(링 · 채움 · 완료 · 남은 · 카테고리 띠) → 진행 중 / 완료 → 목록.
// 목록 줄 = 아이콘 · 이름(그룹 태그) · 한/목표 · % · 얇은 바, 누르면 13번 고치기. 6개 넘으면 검색 · 정렬 · 카테고리 묶음.
// 진행은 /today(progress · target — 달 챌린지는 쉰 주만큼 줄인 목표), 카드는 /challenges. 계산은 서버 값 그대로(lib/challenge-list.ts 는 고르고 늘어놓기만).
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Chip, IconTile, ListRow, Loading, Pressable, Text } from '@/components/ui';
import {
  ApiError,
  type ChallengeCard,
  continueWeek,
  dismissSuggestion,
  getChallenges,
  getMonthlyGoals,
} from '@/lib/api';
import { iconFor } from '@/lib/challenge-icon';
import { arrange, groupByCategory, type Item, MANY, mergeItems, type Sort, categoryLabel } from '@/lib/challenge-list';
import { PERIOD_LABEL } from '@/lib/challenge-draft';
import { FEATURES } from '@/lib/features';
import { monthLabel } from '@/lib/month';
import { getToday } from '@/lib/records';
import { addDaysIso } from '@/lib/review';
import { useSession } from '@/lib/session';
import { minutesKo } from '@/lib/time';
import { radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { useEdge, useLook, usePalette } from '@/lib/use-palette';
import { USER_TYPE_OPTIONS } from '@/lib/user-types';

const OPS = [1, 0.7, 0.45, 0.28]; // 카테고리 띠 — 강조색 하나를 진하기로만 나눔(색 늘리지 않음)

export default function ChallengesScreen() {
  const c = usePalette();
  const look = useLook(); // 간격 설정이 화면 양옆 · 칸 사이도(#161)
  const edge = useEdge(); // 직접 그린 흰 상자도 카드 테두리(#156)
  const { me } = useSession();
  const week = useApi((signal) => getChallenges('current', signal));
  const today = useApi((signal) => getToday(signal)); // 진행
  const goals = useApi((signal) => getMonthlyGoals('current', signal)); // 이번 달 목표(#37) — 실패하면 줄만 숨김
  const [tab, setTab] = useState<'ing' | 'full'>('ing');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('left');
  const [closed, setClosed] = useState<Set<string> | null>(null); // null = 처음(첫 묶음만 펼침)
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // 13번에서 만들고 · 고치고 돌아오면 다시. 처음 포커스는 useApi 가 이미 불렀다
  const focused = useRef(false);
  const { reload: r1 } = week;
  const { reload: r2 } = today;
  const { reload: r3 } = goals;
  useFocusEffect(
    useCallback(() => {
      if (focused.current) {
        r1();
        r2();
        r3();
      }
      focused.current = true;
    }, [r1, r2, r3]),
  );

  if (week.error instanceof ApiError && week.error.status === 401) return <Redirect href="/" />;
  if (!week.data) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Loading error={week.error} onRetry={week.reload} />
        </View>
      </SafeAreaView>
    );
  }
  const d = week.data;
  const prog = today.data && !today.data.offline ? today.data.challenges : (today.data?.challenges ?? []);
  const items = mergeItems(d.challenges, prog);
  const ing = items.filter((x) => !x.full);
  const done = items.filter((x) => x.full);
  const tabItems = tab === 'ing' ? ing : done;
  const many = tabItems.length > MANY;
  const list = arrange(items, tab, many ? q : '', sort);
  const grouped = many && !q.trim() ? groupByCategory(list) : null;
  const groups = grouped && grouped.length > 1 ? grouped : null; // 묶음이 하나뿐이면 그냥 목록
  const isClosed = (name: string) => (closed ? closed.has(name) : groups?.[0]?.name !== name);
  const toggle = (name: string) => {
    const next = new Set(closed ?? (groups ?? []).slice(1).map((g) => g.name));
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setClosed(next);
  };

  // 요약은 시간 챌린지만(분 · 회를 더하지 않게). 완료 수는 전부
  const timed = items.filter((x) => !x.count && x.target);
  const G = timed.reduce((s, x) => s + (x.target ?? 0), 0);
  const D = timed.reduce((s, x) => s + Math.min(x.progress, x.target ?? 0), 0);
  const cats: [string, number][] = [];
  for (const x of timed) {
    const k = categoryLabel(x.card);
    const v = Math.min(x.progress, x.target ?? 0);
    const e = cats.find((cc) => cc[0] === k);
    if (e) e[1] += v;
    else cats.push([k, v]);
  }
  const shownCats = cats.filter((e) => e[1] > 0);

  const recs =
    d.firstWeek && d.challenges.length === 0
      ? (USER_TYPE_OPTIONS.find((o) => o.key === me?.types?.[0])?.challenges ?? [])
      : [];
  const sg = FEATURES.suggestion ? d.suggestion : null; // 덤(#139)
  const doContinue = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      await continueWeek('current');
      week.reload();
      today.reload();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '이어하지 못했어요');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView
        contentContainerStyle={[styles.pad, { paddingHorizontal: look.gutter, gap: look.gap }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.titleRow}>
          <View style={styles.grow}>
            <Text kind="title2" accessibilityRole="header">
              챌린지
            </Text>
            <Text kind="xs" color="inkSub" num>
              {d.gapMinutes !== null
                ? `이번 주 ${minutesKo(d.usedMinutes)} 정함 · 틈 ${minutesKo(d.gapMinutes)}`
                : '이번 주'}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/challenges/new')}
            accessibilityRole="button"
            accessibilityLabel="챌린지 추가"
            hitSlop={8}
            style={[styles.addBtn, edge]}
          >
            <Text kind="sub" style={styles.bold}>
              + 추가
            </Text>
          </Pressable>
        </View>

        {/* 이어하기 대기 — 지난주 것 버튼 한 번 */}
        {d.pending.length ? (
          <Card>
            <Text kind="row">지난주 챌린지 {d.pending.length}개를 이어갈까요?</Text>
            <Text kind="sub" color="inkSub">
              {/* 단위까지(#165 한 바퀴 — '독서 이번 주 2' 가 2회인지 2시간인지 안 읽혔음) */}
              {d.pending
                .map((p) => {
                  const m = d.challenges.find((x) => x.id === p.id)?.measure;
                  const t = m === 'time' ? minutesKo(p.lastTarget) : `${p.lastTarget}회`;
                  return `${p.name} ${PERIOD_LABEL[p.period]} ${t}`;
                })
                .join(' · ')}
            </Text>
            <Button kind="secondary" onPress={() => void doContinue()} busy={busy}>
              같은 목표로 이어하기
            </Button>
          </Card>
        ) : null}

        {items.length === 0 ? (
          <Card>
            {recs.length ? (
              <>
                <Text kind="row">첫 주예요. 이런 건 어때요?</Text>
                <View style={styles.chips}>
                  {recs.map((name) => (
                    <Chip
                      key={name}
                      label={name}
                      onPress={() => router.push({ pathname: '/challenges/new', params: { name } })}
                    />
                  ))}
                </View>
              </>
            ) : (
              <Text kind="sub" color="inkSub">
                아직 정한 챌린지가 없어요
              </Text>
            )}
            <Button onPress={() => router.push('/challenges/new')}>챌린지 만들기</Button>
          </Card>
        ) : (
          <>
            {/* 요약 카드 — 이번 주 채움 한눈에 */}
            <Card style={styles.sum}>
              <View style={styles.sumTop}>
                <Ring ratio={G ? D / G : 0} track={c.soft} fill={c.teum} ink={c.ink} />
                <View style={styles.grow}>
                  <Text kind="xs" color="inkSub">
                    이번 주 채움
                  </Text>
                  <Text kind="title2" num>
                    {minutesKo(D)}
                    <Text kind="sub" color="inkSub" num>{` / ${minutesKo(G)}`}</Text>
                  </Text>
                </View>
                <View style={styles.sumRight}>
                  <Text kind="xs" color="inkSub" num>
                    완료{' '}
                    <Text kind="xs" style={styles.b}>
                      {done.length}
                    </Text>
                  </Text>
                  <Text kind="xs" color="inkSub" num>
                    남은 {minutesKo(Math.max(0, G - D))}
                  </Text>
                </View>
              </View>
              {shownCats.length ? (
                <>
                  <View style={[styles.stack, { backgroundColor: c.soft }]}>
                    {shownCats.map(([k, v], i) => (
                      <View
                        key={k}
                        style={{ width: `${(v / G) * 100}%`, backgroundColor: c.teum, opacity: OPS[i % 4] }}
                      />
                    ))}
                  </View>
                  <View style={styles.legend}>
                    {shownCats.map(([k, v], i) => (
                      <View key={k} style={styles.lg}>
                        <View style={[styles.lgDot, { backgroundColor: c.teum, opacity: OPS[i % 4] }]} />
                        <Text kind="xs" color="inkSub" num>{`${k} ${minutesKo(v)}`}</Text>
                      </View>
                    ))}
                  </View>
                </>
              ) : null}
            </Card>

            {/* 진행 중 / 완료 — 한 기준으로만 나눔(그룹은 태그) */}
            <View style={[styles.seg, { backgroundColor: c.soft }]} accessibilityRole="tablist">
              {(
                [
                  ['ing', '진행 중', ing.length],
                  ['full', '완료', done.length],
                ] as const
              ).map(([k, label, n]) => (
                <Pressable
                  key={k}
                  onPress={() => {
                    setTab(k);
                    setQ('');
                    setClosed(null);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === k }}
                  style={[styles.segBtn, tab === k && { backgroundColor: c.surface }]}
                >
                  <Text kind="row" color={tab === k ? 'ink' : 'inkSub'} num>
                    {`${label} ${n}`}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* 많을 때만: 검색 · 정렬 */}
            {many ? (
              <View style={styles.tools}>
                <TextInput
                  value={q}
                  onChangeText={setQ}
                  placeholder="챌린지 찾기"
                  placeholderTextColor={c.inkSub}
                  accessibilityLabel="챌린지 찾기"
                  autoCorrect={false}
                  style={[styles.search, edge, { color: c.ink }]}
                />
                <Pressable
                  onPress={() => setSort(sort === 'left' ? 'name' : 'left')}
                  accessibilityRole="button"
                  accessibilityLabel="정렬 바꾸기"
                  style={[styles.sortBtn, edge]}
                >
                  <Text kind="sub" style={styles.bold}>
                    {sort === 'left' ? '많이 남은 순 ↕' : '이름순 ↕'}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {list.length === 0 ? (
              <Card>
                <Text kind="sub" color="inkSub" style={styles.center}>
                  {q.trim()
                    ? `'${q.trim()}' 챌린지가 없어요`
                    : tab === 'full'
                      ? '아직 다 채운 챌린지가 없어요'
                      : '다 채웠어요'}
                </Text>
              </Card>
            ) : groups ? (
              groups.map((g) => {
                const open = !isClosed(g.name);
                const t = g.items.filter((x) => !x.count && x.target);
                const gd = t.reduce((s, x) => s + Math.min(x.progress, x.target ?? 0), 0);
                const gg = t.reduce((s, x) => s + (x.target ?? 0), 0);
                return (
                  <Card key={g.name} style={styles.listCard}>
                    <Pressable
                      onPress={() => toggle(g.name)}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: open }}
                      style={styles.gh}
                    >
                      <Text kind="row" style={styles.grow}>
                        {g.name}
                      </Text>
                      <Text kind="xs" color="inkSub" num>
                        {`${g.items.length}개${gg ? ` · ${minutesKo(gd)} / ${minutesKo(gg)}` : ''}`}
                      </Text>
                      <Text kind="xs" color="inkSub" aria-hidden>
                        {open ? '▴' : '▾'}
                      </Text>
                    </Pressable>
                    {open ? g.items.map((x) => <Row key={x.card.id} x={x} line />) : null}
                  </Card>
                );
              })
            ) : (
              <Card style={styles.listCard}>
                {list.map((x, i) => (
                  <Row key={x.card.id} x={x} line={i > 0} />
                ))}
              </Card>
            )}
          </>
        )}

        {/* 덤 · 이번 달 목표 · 지난주 돌아보기 — 목록 아래 줄 */}
        {sg ? (
          <View style={[styles.suggest, edge]}>
            <View style={styles.grow}>
              <Text kind="xs" color="teum">
                틈이 제안해요
              </Text>
              <Text kind="row" numberOfLines={1}>
                {`${sg.name} ${sg.measure === 'time' && !sg.isHabit ? minutesKo(sg.target) : `${sg.target}회`}${sg.period === 'month' ? '(이번 달)' : ''}`}
              </Text>
            </View>
            <Button
              kind="text"
              onPress={() =>
                router.push({
                  pathname: '/challenges/new',
                  params: {
                    name: sg.name,
                    measure: sg.measure,
                    period: sg.period,
                    habit: sg.isHabit ? '1' : '0',
                    target: String(sg.target),
                    ...(sg.categoryId ? { categoryId: sg.categoryId } : {}),
                  },
                })
              }
            >
              담기
            </Button>
            <Pressable
              onPress={() => void dismissSuggestion(sg.key).then(week.reload, () => setErr('연결되면 넘길 수 있어요'))}
              accessibilityRole="button"
              accessibilityLabel="괜찮아요, 이번 주엔 안 보기"
              hitSlop={8}
              style={styles.close}
            >
              <Text kind="sub" color="inkSub" aria-hidden>
                ✕
              </Text>
            </Pressable>
          </View>
        ) : null}
        {(FEATURES.monthlyGoals && goals.data) || !d.firstWeek ? (
          <Card style={styles.listCard}>
            {FEATURES.monthlyGoals && goals.data ? (
              <ListRow
                first
                title={`${monthLabel(goals.data.month)} 목표`}
                right={goals.data.goals.length ? `${goals.data.goals.length}개` : '정하기'}
                onPress={() => router.push({ pathname: '/month', params: { month: goals.data?.month } })}
              />
            ) : null}
            {!d.firstWeek ? (
              <ListRow
                first={!(FEATURES.monthlyGoals && goals.data)}
                title="지난주 돌아보기"
                onPress={() => router.push({ pathname: '/review', params: { week: addDaysIso(d.weekStart, -7) } })}
              />
            ) : null}
          </Card>
        ) : null}
        {err ? (
          <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
            {err}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

// 줄: 아이콘 · 이름(그룹 태그) · 한/목표 · % (다 채우면 초록 '완료') · 얇은 바. 목표 없으면 '목표 정하기'
function Row({ x, line }: { x: Item<ChallengeCard>; line: boolean }) {
  const c = usePalette();
  const ch = x.card;
  const r = x.target ? Math.min(1, x.progress / x.target) : 0;
  const meta = x.target
    ? x.count
      ? `${x.progress}회 / ${x.target}회`
      : `${minutesKo(x.progress)} / ${minutesKo(x.target)}` // 홈과 같은 표기(#165 — '0.3/3h' 가 15분으로 안 읽혔음)
    : x.count
      ? `${x.progress}회`
      : minutesKo(x.progress);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/challenges/new', params: { id: ch.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${ch.name}${ch.groupName ? ` (${ch.groupName})` : ''} ${meta}${x.full ? ' 완료' : x.target ? ` ${Math.round(r * 100)}%` : ' 목표 없음'}, 고치기`}
      style={[styles.row, line && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
    >
      <IconTile icon={iconFor(ch.name, ch.categoryName)} size={34} />
      <View style={styles.cb}>
        <View style={styles.rowTop}>
          <Text kind="row" numberOfLines={1} style={styles.name}>
            {ch.name}
          </Text>
          {ch.groupName ? (
            <View style={[styles.tag, { backgroundColor: c.soft }]}>
              <Text kind="xs" color="inkSub" numberOfLines={1} style={styles.tagText}>
                {ch.groupName}
              </Text>
            </View>
          ) : null}
          <Text kind="xs" color="inkSub" num style={styles.meta}>
            {meta}
          </Text>
          <Text kind="sub" color={x.full ? 'teum' : x.target ? 'ink' : 'inkSub'} num style={styles.pct}>
            {x.full ? '완료' : x.target ? `${Math.round(r * 100)}%` : '목표 정하기'}
          </Text>
        </View>
        {x.target ? (
          <View style={[styles.track, { backgroundColor: c.soft }]}>
            <View style={[styles.fill, { width: `${r * 100}%`, backgroundColor: c.teum }]} />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

// 요약 링(52) + 가운데 %
function Ring({ ratio, track, fill, ink }: { ratio: number; track: string; fill: string; ink: string }) {
  const r = 23;
  const len = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, ratio));
  return (
    <View
      style={styles.ring}
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
    >
      <Svg width={52} height={52} viewBox="0 0 56 56" style={StyleSheet.absoluteFill}>
        <Circle cx={28} cy={28} r={r} fill="none" stroke={track} strokeWidth={7} />
        {v > 0 ? (
          <Circle
            cx={28}
            cy={28}
            r={r}
            fill="none"
            stroke={fill}
            strokeWidth={7}
            strokeLinecap="round"
            strokeDasharray={`${len} ${len}`}
            strokeDashoffset={len * (1 - v)}
            transform="rotate(-90 28 28)"
          />
        ) : null}
      </Svg>
      <Text kind="xs" num style={[styles.b, { color: ink }]}>
        {`${Math.round(v * 100)}%`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.xl, gap: space.m },
  titleRow: { flexDirection: 'row', alignItems: 'center', minHeight: 34 },
  grow: { flex: 1, minWidth: 0 },
  bold: { fontWeight: '600' },
  b: { fontWeight: '700' },
  center: { textAlign: 'center' },
  addBtn: { minHeight: 32, paddingHorizontal: space.m, borderRadius: radius.pill, justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  sum: { gap: space.m },
  sumTop: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  sumRight: { alignItems: 'flex-end', gap: 2 },
  ring: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  stack: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.m, rowGap: 2 },
  lg: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  lgDot: { width: 8, height: 8, borderRadius: 2 },
  seg: { flexDirection: 'row', borderRadius: radius.l, padding: 3 },
  segBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 36, borderRadius: radius.m + 2 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  search: { flex: 1, minWidth: 0, height: 38, borderRadius: radius.l, paddingHorizontal: space.m, fontSize: 14 },
  sortBtn: { height: 38, paddingHorizontal: space.m, borderRadius: radius.l, justifyContent: 'center' },
  listCard: { paddingVertical: space.xs, gap: 0 },
  gh: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 44 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.m },
  cb: { flex: 1, minWidth: 0, gap: 6 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  name: { flexShrink: 1 },
  tag: { borderRadius: 6, paddingHorizontal: 6, maxWidth: 90 },
  tagText: { fontWeight: '600' },
  meta: { marginLeft: 'auto' },
  pct: { minWidth: 34, textAlign: 'right', fontWeight: '700' },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2 },
  suggest: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    borderRadius: radius.l,
    paddingLeft: space.l,
    paddingRight: space.s,
    paddingVertical: space.s,
  },
  close: { minWidth: 36, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
