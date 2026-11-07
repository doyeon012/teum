// 8 내 챌린지 정하기 — 챌린지 탭(①에선 혼자뿐이라 탭 = 정하기, 10-25 결정). #37: 맨 위 이번 달 목표(→ 17번), 카드에 연결된 목표. #38: 그룹이 있으면 맨 위에 '내 그룹'(링크 복사·같이 하기), 없으면 아래 '+ 그룹 만들기'.
// GET /challenges?week=current 한 장: 틈 사용량 바 → 이어하기 띠 → 카드 → 첫 주 추천 → + 챌린지 · 이번 주 시작.
// 지난주 것은 '이어하기' 버튼 한 번으로 들어오고, 대부분 숫자만 보고 시작한다(스토리보드 8번). 회고에서 '다음 주로' 넘긴 못 채운 양은 카드에 표시만(목표엔 안 더함, 10-26).
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Chip, Empty, Loading, Pressable, ProgressBar, TeumRatio, Text, Warn } from '@/components/ui';
import { CreateGroup, GroupSection } from '@/components/group-section';
import {
  ApiError,
  type ChallengeCard,
  continueWeek,
  dismissSuggestion,
  getChallenges,
  getGroups,
  getMonthlyGoals,
  getRankings,
} from '@/lib/api';
import { monthLabel } from '@/lib/month';
import { rankSummary } from '@/lib/ranking';
import { MEASURE_LABEL, PERIOD_LABEL, percentOfGap } from '@/lib/challenge-draft';
import { useSession } from '@/lib/session';
import { addDaysIso } from '@/lib/review';
import { minutesKo } from '@/lib/time';
import { radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';
import { USER_TYPE_OPTIONS } from '@/lib/user-types';

// 12 '내 순위 요약'(#124) — 친구 범위 이번 주. 나뿐이면 줄 없음. 누르면 30번. 그룹 묶음을 다시 불러오면 같이(deps)
function RankLine({ groups }: { groups: unknown[] }) {
  const r = useApi((signal) => getRankings({ scope: 'friends', period: 'week' }, signal), [groups]);
  const line = r.data ? rankSummary(r.data) : null;
  if (!line) return null;
  return (
    <Pressable
      onPress={() => router.push('/rankings')}
      accessibilityRole="button"
      accessibilityLabel={`${line}, 순위 보기`}
      style={styles.rankLine}
    >
      <Text kind="sub" color="accent">
        {line} ›
      </Text>
    </Pressable>
  );
}

export default function ChallengesScreen() {
  const c = usePalette();
  const { me } = useSession();
  const week = useApi((signal) => getChallenges('current', signal));
  const groups = useApi((signal) => getGroups(signal)); // 실패해도 정하기는 보이게 — 그룹 칸만 숨김
  const goals = useApi((signal) => getMonthlyGoals('current', signal)); // 6 이번 달 목표(#37) — 실패하면 칸만 숨김
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // 13번에서 만들고·고치고 돌아오면 다시(settings 와 같은 패턴). 처음 포커스는 useApi 가 이미 불렀다
  const focused = useRef(false);
  const { reload } = week;
  const reloadGroups = groups.reload;
  const reloadGoals = goals.reload;
  useFocusEffect(
    useCallback(() => {
      if (focused.current) {
        reload();
        reloadGroups();
        reloadGoals();
      }
      focused.current = true;
    }, [reload, reloadGroups, reloadGoals]),
  );

  if (week.error instanceof ApiError && week.error.status === 401) return <Redirect href="/" />;
  if (!week.data) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Text kind="title">챌린지</Text>
          <Loading error={week.error} onRetry={week.reload} />
        </View>
      </SafeAreaView>
    );
  }

  const d = week.data;
  const gap = d.gapMinutes;
  const over = gap !== null && d.usedMinutes > gap;
  const recs =
    d.firstWeek && d.challenges.length === 0
      ? (USER_TYPE_OPTIONS.find((o) => o.key === me?.types?.[0])?.challenges ?? [])
      : [];

  const doContinue = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      await continueWeek('current');
      week.reload();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '이어하지 못했어요');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <Text kind="title">이번 주 챌린지</Text>

        {/* 6 이번 달 목표(17번에서 정한 것, #37). 없으면 한 줄로만 묻는다 — 월 목표는 선택 */}
        {goals.data ? (
          goals.data.goals.length ? (
            <Pressable
              onPress={() => router.push({ pathname: '/month', params: { month: goals.data?.month } })}
              accessibilityRole="button"
              accessibilityLabel={`${monthLabel(goals.data.month)} 목표 ${goals.data.goals.length}개, 고치기`}
              style={[styles.row, { backgroundColor: c.surface, borderColor: c.cardBorder }]}
            >
              <View style={styles.rowHead}>
                <Text kind="sub" color="inkSub" style={styles.grow}>
                  {monthLabel(goals.data.month)} 목표
                </Text>
                <Text kind="sub" color="accent">
                  고치기 ›
                </Text>
              </View>
              <Text kind="body2">
                {goals.data.goals.map((g) => (g.doneAt ? `${g.sentence} ✓` : g.sentence)).join(' · ')}
              </Text>
            </Pressable>
          ) : (
            <Button
              kind="text"
              onPress={() => router.push({ pathname: '/month', params: { month: goals.data?.month } })}
            >
              {`${monthLabel(goals.data.month)} 목표도 정할래요? ›`}
            </Button>
          )
        ) : null}

        {groups.data?.length ? <RankLine groups={groups.data} /> : null}

        {groups.data?.length ? (
          <GroupSection
            groups={groups.data}
            onChanged={() => {
              groups.reload();
              week.reload();
            }}
          />
        ) : null}

        {/* 1 틈 사용량 — 챌린지를 넣을수록 '아직 안 정한 틈'이 줄어든다(오늘 탭 '남은 틈'은 기록 기준이라 이름을 나눔, 11-07 #88). 넘쳐도 막지 않고 경고만 */}
        <Card>
          {gap === null ? (
            <Text kind="sub" color="inkSub">
              시간표를 넣으면 이번 주 틈 중 얼마를 쓰는지 보여요
            </Text>
          ) : (
            <>
              <Text kind="body2" num>
                틈 {minutesKo(gap)} 중 {minutesKo(d.usedMinutes)} 쓰기로
              </Text>
              <ProgressBar ratio={gap ? d.usedMinutes / gap : 0} />
              <Text kind="sub" color="inkSub" num>
                {over ? `틈보다 ${minutesKo(d.usedMinutes - gap)} 많아요` : `아직 안 정한 틈 ${minutesKo(gap - d.usedMinutes)}`}
              </Text>
            </>
          )}
          {over ? <Warn>틈보다 큰 계획이에요. 그대로 시작해도 되고, 카드를 눌러 줄일 수 있어요</Warn> : null}
        </Card>

        {/* 이어하기 대기 — 지난주 것 버튼 한 번 */}
        {d.pending.length ? (
          <Card>
            <Text kind="strong">지난주 챌린지 {d.pending.length}개를 이어갈까요?</Text>
            <Text kind="sub" color="inkSub">
              {d.pending.map((p) => `${p.name} ${targetShort(p.lastTarget, p.period)}`).join(' · ')}
            </Text>
            <Button kind="secondary" onPress={() => void doContinue()} busy={busy}>
              같은 목표로 이어하기
            </Button>
            {err ? (
              <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
                {err}
              </Text>
            ) : null}
          </Card>
        ) : null}

        {/* 2 카드 — 누르면 13번 수정 */}
        {d.challenges.length ? (
          <View style={styles.list}>
            {d.challenges.map((ch) => (
              <ChallengeRow
                key={ch.id}
                ch={ch}
                gap={gap}
                goalName={goals.data?.goals.find((g) => g.id === ch.myPeriod?.monthlyGoalId)?.sentence}
              />
            ))}
          </View>
        ) : recs.length ? (
          <Card>
            <Text kind="strong">첫 주예요. 이런 건 어때요?</Text>
            <Text kind="sub" color="inkSub">
              눌러서 담기 — 이름만 채워 두니 목표는 직접 정해요
            </Text>
            <View style={styles.chips}>
              {recs.map((name) => (
                <Chip
                  key={name}
                  label={name}
                  onPress={() => router.push({ pathname: '/challenges/new', params: { name } })}
                />
              ))}
            </View>
          </Card>
        ) : (
          <Empty title="아직 정한 챌린지가 없어요" body="이번 주 틈 중 얼마를 쓸지 정해 보세요" />
        )}

        {/* 3 앱 제안 1개(#35) — 담기 = 13번을 채워 열기, 괜찮아요 = 이번 주엔 다시 안 뜸(이유 안 물음) */}
        {d.suggestion ? (
          <View style={[styles.suggest, { backgroundColor: c.soft }]}>
            <Text kind="xs" color="accent">
              틈이 제안해요
            </Text>
            <Text kind="body2">
              {`${d.suggestion.name} ${d.suggestion.measure === 'time' && !d.suggestion.isHabit ? minutesKo(d.suggestion.target) : `${d.suggestion.target}회`}${d.suggestion.period === 'month' ? '(이번 달)' : ''} 해볼래요?`}
            </Text>
            <View style={styles.suggestRow}>
              <Button
                kind="secondary"
                onPress={() =>
                  router.push({
                    pathname: '/challenges/new',
                    params: {
                      name: d.suggestion!.name,
                      measure: d.suggestion!.measure,
                      period: d.suggestion!.period,
                      habit: d.suggestion!.isHabit ? '1' : '0',
                      target: String(d.suggestion!.target),
                      ...(d.suggestion!.categoryId ? { categoryId: d.suggestion!.categoryId } : {}),
                    },
                  })
                }
              >
                담기
              </Button>
              <Button
                kind="text"
                onPress={() => {
                  const key = d.suggestion!.key;
                  void dismissSuggestion(key).then(week.reload, () => setErr('연결되면 넘길 수 있어요'));
                }}
              >
                괜찮아요
              </Button>
            </View>
          </View>
        ) : null}

        {/* 4·5 + 챌린지 · 이번 주 시작(→ 오늘). 정하기는 바로 저장되니 '시작'은 이동만 */}
        <Button kind="secondary" onPress={() => router.push('/challenges/new')}>
          + 챌린지
        </Button>
        {groups.data ? <CreateGroup onCreated={groups.reload} /> : null}
        {d.challenges.length ? <Button onPress={() => router.replace('/today')}>이번 주 시작</Button> : null}
        {!d.firstWeek ? (
          <Button
            kind="text"
            onPress={() => router.push({ pathname: '/review', params: { week: addDaysIso(d.weekStart, -7) } })}
          >
            지난주 돌아보기 ›
          </Button>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function targetShort(target: number, period: 'week' | 'month'): string {
  return `${PERIOD_LABEL[period]} ${target}`;
}

// 카드 한 줄: 이름 · 측정·기간·반복 · 카테고리 · 목표 · '틈의 n%'. 습관은 '틈 0분'. 목표 없으면 '이번 주 목표 정하기'
function ChallengeRow({ ch, gap, goalName }: { ch: ChallengeCard; gap: number | null; goalName?: string }) {
  const c = usePalette();
  const p = ch.myPeriod;
  const target = p
    ? ch.measure === 'time'
      ? minutesKo(p.target)
      : ch.measure === 'count_min'
        ? `${p.target}회 · 1회 ${minutesKo(p.minSessionMinutes ?? 0)} 이상`
        : `${p.target}회`
    : null;
  const pct = gap && p && !ch.isHabit && ch.measure !== 'count' ? percentOfGap(ch.weekUseMinutes, gap) : null;
  const meta = [
    ch.isHabit ? '습관 · 틈 0분' : MEASURE_LABEL[ch.measure],
    PERIOD_LABEL[ch.period],
    ch.repeats ? '이어하기' : '끝나면 끝',
  ].join(' · ');
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/challenges/new', params: { id: ch.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${ch.name} 고치기`}
      style={[styles.row, { backgroundColor: c.surface, borderColor: c.cardBorder }]}
    >
      <View style={styles.rowHead}>
        <Text kind="body2" style={styles.grow}>
          {ch.name}
        </Text>
        {pct !== null ? <TeumRatio percent={pct} /> : null}
      </View>
      <Text kind="sub" color="inkSub">
        {ch.groupName ? `${ch.groupName} · ` : ''}
        {meta}
        {ch.categoryName ? ` · ${ch.categoryName}` : ''}
      </Text>
      {goalName ? (
        <Text kind="xs" color="accent" numberOfLines={1}>
          월 목표 · {goalName}
        </Text>
      ) : null}
      <Text kind="sub" color={target ? 'ink' : 'accent'} num>
        {target ? `목표 ${target}` : '이번 주 목표 정하기 ›'}
        {ch.carried
          ? ` · 지난주에서 +${ch.measure === 'time' && !ch.isHabit ? minutesKo(ch.carried) : `${ch.carried}회`} 넘어옴`
          : ''}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rankLine: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  suggest: { borderRadius: radius.m, padding: space.m, gap: space.xs },
  suggestRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingVertical: space.xl, gap: space.m },
  list: { gap: space.s },
  row: { borderRadius: radius.l, padding: space.l, gap: space.xs, borderWidth: 1 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  grow: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
