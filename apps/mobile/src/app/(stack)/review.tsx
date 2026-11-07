// 15 주말 회고 · 20 첫 주 회고 — GET /weeks/{w}/review 한 장(화면별데이터 15·20). 첫 주는 같은 화면에서 칸만 숨긴다.
// 의도대로 쓴 시간 · 기록 안 된 시간 → 카테고리 막대 → 챌린지 결과(다음 주로 / 여기까지) → 쌓인 것 · 연속 → '다음 주 틈 보기'(6번).
// 문구 원칙: "흘려보낸"·"실패"·빨강 없음. 확정 전(월 12:00 전)엔 '바뀔 수 있어요'. 팀 결과(#43) 카드. 월 마지막 주면 월 회고 + 다음 달 목표(17번) 카드(#37).
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Chip, Loading, Pressable, ProgressBar, Text } from '@/components/ui';
import { ApiError, getReview, type ReviewChallenge, submitReview } from '@/lib/api';
import { kstMondayOf, kstToday } from '@/lib/challenge-draft';
import { adjustLine, initialChoices, resultLine, streakLine, weekRangeKo } from '@/lib/review';
import { isLastWeekOfMonth, monthLabel, monthOfWeek, shiftMonth } from '@/lib/month';
import { battleLine } from '@/lib/battle';
import { minutesKo } from '@/lib/time';
import { radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

type Outcome = 'carry' | 'stop';

export default function ReviewScreen() {
  const c = usePalette();
  const { week: param } = useLocalSearchParams<{ week?: string }>();
  const week = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : 'current'; // 경로에 그대로 들어가서 모양만 받음(#90 — '../admin' 같은 값)
  const review = useApi((signal) => getReview(week, signal), [week]);
  const [picked, setPicked] = useState<Record<string, Outcome>>({}); // 이번에 바꾼 것만 — 나머지는 서버의 고른 값(없으면 '여기까지')
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const data = review.data;
  if (review.error instanceof ApiError && review.error.status === 401) return <Redirect href="/" />;
  if (!data) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Text kind="title">회고</Text>
          <Loading error={review.error} onRetry={review.reload} />
        </View>
      </SafeAreaView>
    );
  }

  const d = data;
  const weekChallenges = d.challenges.filter((ch) => ch.period === 'week');
  const monthChallenges = d.challenges.filter((ch) => ch.period === 'month');
  const maxCat = Math.max(1, ...d.categories.map((x) => x.minutes));
  const streak = streakLine(d.streak, d.bestStreak, d.firstWeek);
  const choices = { ...initialChoices(d.challenges), ...picked };

  const finish = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      await submitReview(
        d.weekStart,
        Object.entries(choices).map(([challengeId, outcome]) => ({ challengeId, outcome })),
      );
      router.replace('/week');
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '회고를 저장하지 못했어요');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <View style={styles.head}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/today'))}
            accessibilityRole="button"
            accessibilityLabel="뒤로"
            hitSlop={12}
            style={styles.back}
          >
            <Text kind="sub" color="accent">‹ 뒤로</Text>
          </Pressable>
          <Text kind="title">
            {d.firstWeek
              ? '첫 주 돌아보기'
              : d.weekStart === kstMondayOf(kstToday())
                ? '이번 주 돌아보기'
                : '지난주 돌아보기'}
          </Text>
          <Text kind="sub" color="inkSub" num>
            {weekRangeKo(d.weekStart, d.weekEnd)}
            {/* 주 행이 없으면(시간표 없음) 확정될 일도 없어 안내를 안 띄운다 */}
            {!d.finalized && d.gapMinutes !== null ? ' · 월요일 12시에 확정돼요. 그 전엔 숫자가 바뀔 수 있어요' : ''}
          </Text>
        </View>

        {d.isRest ? (
          <Card>
            <Text kind="strong">쉬어간 주예요</Text>
            <Text kind="sub" color="inkSub">
              연속은 끊기지 않고 그대로예요
            </Text>
          </Card>
        ) : null}

        {/* 1 의도대로 쓴 시간 · 기록 안 된 시간(첫 주는 뺌) */}
        <Card>
          <Text kind="sub" color="inkSub">
            의도대로 쓴 시간
          </Text>
          <Text kind="hero" num>
            {minutesKo(d.usedMinutes)}
          </Text>
          {!d.firstWeek && d.unrecordedMinutes !== null ? (
            <Text kind="sub" color="inkSub" num>
              틈 {minutesKo(d.gapMinutes ?? 0)} 중 기록 안 된 시간 {minutesKo(d.unrecordedMinutes)}
            </Text>
          ) : null}
          {d.advice ? <Text kind="body">{d.advice}</Text> : null}
        </Card>

        {/* 2 카테고리 막대 — accent 한 색, 이름 글자를 붙인다(UI방향) */}
        {!d.firstWeek && d.categories.length ? (
          <Card>
            <Text kind="strong">어디에 썼나</Text>
            {d.categories.map((cat) => (
              <View
                key={cat.id ?? 'none'}
                style={styles.catRow}
                accessible
                accessibilityLabel={`${cat.name} ${minutesKo(cat.minutes)}`}
              >
                <View style={styles.catHead}>
                  <Text kind="sub" style={styles.grow}>
                    {cat.name}
                  </Text>
                  <Text kind="sub" color="inkSub" num>
                    {minutesKo(cat.minutes)}
                  </Text>
                </View>
                <ProgressBar ratio={cat.minutes / maxCat} />
              </View>
            ))}
          </Card>
        ) : null}

        {/* 3 챌린지 결과 — 주 챌린지는 다음 주로 / 여기까지, 달 챌린지는 진행만(월 회고 ④) */}
        {weekChallenges.length || monthChallenges.length ? (
          <Card>
            <Text kind="strong">챌린지</Text>
            {weekChallenges.map((ch) => (
              <ResultRow
                key={ch.id}
                ch={ch}
                choice={choices[ch.id]}
                onChoose={(o) => setPicked((cur) => ({ ...cur, [ch.id]: o }))}
              />
            ))}
            {monthChallenges.map((ch) => (
              <ResultRow key={ch.id} ch={ch} />
            ))}
          </Card>
        ) : null}

        {/* 5 쌓인 것 · 연속 */}
        <Card>
          <Text kind="strong">쌓인 것</Text>
          {!d.firstWeek && d.monthCategories.length ? (
            <Text kind="sub" num>
              이번 달 {d.monthCategories.map((x) => `${x.name} ${minutesKo(x.minutes)}`).join(' · ')}
            </Text>
          ) : null}
          <Text kind="sub" num>
            올해 해본 챌린지 {d.yearChallenges}개
          </Text>
          {streak ? (
            <Text kind="sub" color="accent" num>
              {streak}
            </Text>
          ) : null}
        </Card>

        {/* 팀 결과(#43) — 이겼든 졌든 '같이 ○% 채웠어요' */}
        {d.battle ? (
          <Card>
            <Text kind="strong">팀 대결</Text>
            <Text kind="strong" color={d.battle.result === 'win' && d.battle.finalized ? 'accent' : 'ink'} num>
              {battleLine(d.battle, '우리 팀')}
            </Text>
          </Card>
        ) : null}

        {/* 월 마지막 주(다음 주 목요일이 다른 달)면 월 회고 + 다음 달 목표(17번, #37) */}
        {isLastWeekOfMonth(d.weekStart) ? (
          <Pressable
            onPress={() =>
              router.push({ pathname: '/month', params: { month: shiftMonth(monthOfWeek(d.weekStart), 1) } })
            }
            accessibilityRole="button"
            style={[styles.monthCard, { backgroundColor: c.soft }]}
          >
            <Text kind="strong" color="accent" style={styles.grow}>
              {monthLabel(monthOfWeek(d.weekStart))} 돌아보기 · {monthLabel(shiftMonth(monthOfWeek(d.weekStart), 1))}{' '}
              목표
            </Text>
            <Text kind="sub" color="accent">
              ›
            </Text>
          </Pressable>
        ) : null}

        <Button onPress={() => void finish()} busy={busy}>
          {d.reviewedAt ? '다시 저장하고 다음 주 틈 보기' : '다음 주 틈 보기'}
        </Button>
        {err ? (
          <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
            {err}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

// 결과 한 줄 + (주 챌린지면) 다음 주로 / 여기까지
function ResultRow({
  ch,
  choice,
  onChoose,
}: {
  ch: ReviewChallenge;
  choice?: Outcome;
  onChoose?: (o: Outcome) => void;
}) {
  return (
    <View style={styles.result}>
      <View style={styles.catHead}>
        <Text kind="strong" style={styles.grow}>
          {ch.name}
        </Text>
        <Text kind="sub" color={ch.achievedRate !== null && ch.achievedRate >= 1 ? 'accent' : 'inkSub'} num>
          {resultLine(ch, minutesKo)}
        </Text>
      </View>
      {ch.achievedRate !== null && ch.achievedRate < 1 ? (
        <View accessible={false} importantForAccessibility="no-hide-descendants">
          <ProgressBar ratio={ch.achievedRate} />
        </View>
      ) : null}
      {adjustLine(ch, minutesKo) ? (
        <Text kind="xs" color="inkSub" num>
          {adjustLine(ch, minutesKo)}
        </Text>
      ) : null}
      {ch.archived ? (
        <Text kind="xs" color="inkSub">
          끝낸 챌린지
        </Text>
      ) : null}
      {ch.choosable && onChoose ? (
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={`${ch.name} 다음 주`}>
          <Chip label="다음 주로" on={choice === 'carry'} onPress={() => onChoose('carry')} />
          <Chip label="이번 주는 여기까지" on={choice === 'stop'} onPress={() => onChoose('stop')} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  monthCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    borderRadius: radius.m,
    padding: space.m,
    minHeight: 44,
  },
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingVertical: space.xl, gap: space.m, paddingBottom: 96 },
  head: { gap: space.xs },
  back: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  catRow: { gap: space.xs },
  catHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  grow: { flex: 1 },
  result: { gap: space.s, paddingVertical: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
