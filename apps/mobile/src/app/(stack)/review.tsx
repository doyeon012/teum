// 15 주말 회고 · 20 첫 주 회고 — GET /weeks/{w}/review 한 장(화면별데이터 15·20). 첫 주는 같은 화면에서 칸만 숨긴다.
// 챌린지에 쓴 시간 · 기록 안 된 시간 → 카테고리 막대 → 챌린지 결과 → 다음 주에도(칩, 켠 것 = 이어가기) → 쌓인 것 · 연속 → '다음 주 틈 보기'(6번).
// 문구 원칙: "흘려보낸"·"실패"·빨강 없음. 확정 전(월 12:00 전)엔 '바뀔 수 있어요'. 팀 결과(#43) 카드. 월 마지막 주면 월 회고 + 다음 달 목표(17번) 카드(#37).
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Chip, ListRow, Loading, ProgressBar, ScreenHeader, Section, Text } from '@/components/ui';
import { FEATURES } from '@/lib/features';
import { ApiError, getReview, type ReviewChallenge, submitReview } from '@/lib/api';
import { kstMondayOf, kstToday } from '@/lib/challenge-draft';
import { adjustLine, initialChoices, resultLine, streakLine, weekRangeKo } from '@/lib/review';
import { isLastWeekOfMonth, monthLabel, monthOfWeek, shiftMonth } from '@/lib/month';
import { battleLine } from '@/lib/battle';
import { minutesKo } from '@/lib/time';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

type Outcome = 'carry' | 'stop';

const shortDate = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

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
          <ScreenHeader title="회고" back={{ fallback: '/today' }} />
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
      setErr(e instanceof ApiError ? e.message : '회고 저장 실패');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        {/* 주 행이 없으면(시간표 없음) 확정될 일도 없어 '확정'을 안 띄운다 */}
        <ScreenHeader
          title={
            d.firstWeek
              ? '첫 주 돌아보기'
              : d.weekStart === kstMondayOf(kstToday())
                ? '이번 주 돌아보기'
                : '지난주 돌아보기'
          }
          back={{ fallback: '/today' }}
          sub={`${weekRangeKo(d.weekStart, d.weekEnd)}${!d.finalized && d.gapMinutes !== null ? ' · 월요일 12시 확정' : ''}`}
        />

        {/* 1 챌린지에 쓴 시간('의도대로 쓴 시간'은 처음 보는 말이라 #165 2차) · 기록 안 된 시간(첫 주는 뺌) — 이 화면에서 하나만 크게 */}
        <Card>
          {d.isRest ? <Text kind="strong">쉬어간 주 · 연속 유지</Text> : null}
          <View>
            <Text kind="sub" color="inkSub">
              챌린지에 쓴 시간
            </Text>
            <Text kind="hero" num>
              {minutesKo(d.usedMinutes)}
            </Text>
          </View>
          {!d.firstWeek && d.unrecordedMinutes !== null ? (
            <Text kind="sub" color="inkSub" num>
              기록 안 된 틈 {minutesKo(d.unrecordedMinutes)}
            </Text>
          ) : null}
          {d.advice ? <Text kind="sub">{d.advice}</Text> : null}
        </Card>

        {/* 2 카테고리 막대 — 채운 틈 색 한 색, 이름 글자를 붙인다(UI방향) */}
        {!d.firstWeek && d.categories.length ? (
          <Card>
            <Section big title="어디에 썼나">
              {d.categories.map((cat, i) => (
                <View
                  key={cat.id ?? 'none'}
                  style={[styles.catRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
                  accessible
                  accessibilityLabel={`${cat.name} ${minutesKo(cat.minutes)}`}
                >
                  <View style={styles.catHead}>
                    <Text kind="body" numberOfLines={1} style={styles.grow}>
                      {cat.name}
                    </Text>
                    <Text kind="sub" color="inkSub" num>
                      {minutesKo(cat.minutes)}
                    </Text>
                  </View>
                  <ProgressBar ratio={cat.minutes / maxCat} />
                </View>
              ))}
            </Section>
          </Card>
        ) : null}

        {/* 3 챌린지 결과 — 주 챌린지는 다음 주로 / 여기까지, 달 챌린지는 진행만(월 회고 ④) */}
        {weekChallenges.length || monthChallenges.length ? (
          <Card>
            <Section big title="챌린지">
              {weekChallenges.map((ch, i) => (
                <ResultRow key={ch.id} ch={ch} first={i === 0} />
              ))}
              {monthChallenges.map((ch, i) => (
                <ResultRow key={ch.id} ch={ch} first={i === 0 && !weekChallenges.length} />
              ))}
            </Section>
          </Card>
        ) : null}

        {/* 4 다음 주에도 — 줄마다 붙던 '다음 주로' 상자 대신 칩 한 줄(11-12 도연 '이 박스가 이상해'). 켠 것 = 이어가기, 끈 것 = 여기까지 */}
        {weekChallenges.some((ch) => ch.choosable) ? (
          <Card>
            <Section big title="다음 주에도">
              <View style={styles.chips}>
                {weekChallenges
                  .filter((ch) => ch.choosable)
                  .map((ch) => (
                    <Chip
                      key={ch.id}
                      small
                      label={ch.name}
                      on={choices[ch.id] === 'carry'}
                      onPress={() =>
                        setPicked((cur) => ({ ...cur, [ch.id]: choices[ch.id] === 'carry' ? 'stop' : 'carry' }))
                      }
                      accessibilityLabel={`${ch.name} 다음 주에도 ${choices[ch.id] === 'carry' ? '켜짐' : '꺼짐'}`}
                    />
                  ))}
              </View>
            </Section>
          </Card>
        ) : null}

        {/* 5 쌓인 것 · 연속 */}
        <Card>
          <Section big title="쌓인 것">
            <ListRow first title="올해 해본 챌린지" right={`${d.yearChallenges}개`} />
            {streak ? <ListRow title="연속" right={streak} /> : null}
            {!d.firstWeek && d.monthCategories.length ? (
              <View style={[styles.textRow, { borderTopColor: c.line }]}>
                <Text kind="body2">이번 달</Text>
                <Text kind="sub" color="inkSub" num>
                  {d.monthCategories.map((x) => `${x.name} ${minutesKo(x.minutes)}`).join(' · ')}
                </Text>
              </View>
            ) : null}
          </Section>
        </Card>

        {/* 팀 결과(#43) — 이겼든 졌든 '같이 ○% 채웠어요' */}
        {d.battle ? (
          <Card>
            <Section big title="팀 대결">
              <Text kind="strong" num style={styles.line}>
                {battleLine(d.battle, '우리 팀')}
              </Text>
            </Section>
          </Card>
        ) : null}

        {/* 월 마지막 주(다음 주 목요일이 다른 달)면 월 회고 + 다음 달 목표(17번, #37) */}
        {FEATURES.monthlyGoals && isLastWeekOfMonth(d.weekStart) ? (
          <Card style={styles.monthCard}>
            <ListRow
              first
              title={`${monthLabel(monthOfWeek(d.weekStart))} 돌아보기 · ${monthLabel(shiftMonth(monthOfWeek(d.weekStart), 1))} 목표`}
              onPress={() =>
                router.push({ pathname: '/month', params: { month: shiftMonth(monthOfWeek(d.weekStart), 1) } })
              }
            />
          </Card>
        ) : null}

        <View style={styles.foot}>
          <Button onPress={() => void finish()} busy={busy}>
            {d.reviewedAt ? '다시 저장하고 다음 주 틈 보기' : '다음 주 틈 보기'}
          </Button>
          {err ? (
            <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
              {err}
            </Text>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// 결과 한 줄 — 이름 · 결과 + 못 채웠으면 진행 바. '다음 주에도'는 아래 칸에서 한 번에
function ResultRow({ ch, first }: { ch: ReviewChallenge; first?: boolean }) {
  const c = usePalette();
  return (
    <View style={[styles.result, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <View style={styles.catHead}>
        <Text kind="body" numberOfLines={1} style={styles.grow}>
          {ch.name}
          {/* 끝낸 챌린지 — 같은 이름 새 챌린지와 나란히 나와도 구분되게 이름 옆에(#165 2차) */}
          {ch.archived ? (
            <Text kind="xs" color="inkSub" num>
              {`  끝냄${ch.archivedOn ? ` · ${shortDate(ch.archivedOn)}` : ''}`}
            </Text>
          ) : null}
        </Text>
        <Text kind="sub" color={ch.achievedRate !== null && ch.achievedRate >= 1 ? 'teum' : 'inkSub'} num>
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: space.xl, gap: space.l }, // 다른 화면과 같은 위 여백 · 짧으면 스크롤 없게(11-12)
  catRow: { gap: space.xs, paddingVertical: space.s },
  catHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  grow: { flex: 1 },
  result: { gap: space.xs, paddingVertical: space.s },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, paddingTop: space.xs },
  textRow: { gap: 2, paddingVertical: space.s, borderTopWidth: StyleSheet.hairlineWidth },
  line: { paddingVertical: space.s },
  monthCard: { paddingVertical: 0 },
  foot: { gap: space.s },
});
