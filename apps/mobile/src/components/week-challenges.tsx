// 8 내 챌린지 정하기 — (11-07 #131) '이번 주' 탭의 요약 카드 아래(틈 → 정하기가 한 화면). 혼자든 그룹이든 '내 목표'는 여기, 남들 진행은 그룹 탭.
// GET /challenges?week=current 한 장: 이번 달 목표 → 틈 사용량 바 → 이어하기 띠 → 카드 → 첫 주 추천 → 앱 제안 → + 챌린지 · 이번 주 시작.
// 지난주 것은 '이어하기' 버튼 한 번으로 들어오고, 대부분 숫자만 보고 시작한다(스토리보드 8번). 회고에서 '다음 주로' 넘긴 못 채운 양은 카드에 표시만(목표엔 안 더함, 10-26).
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Chip, ListRow, Loading, Pressable, Text } from '@/components/ui';
import { FEATURES } from '@/lib/features';
import { ApiError, type ChallengeCard, type ChallengesWeek, continueWeek, dismissSuggestion, getMonthlyGoals } from '@/lib/api';
import { monthLabel } from '@/lib/month';
import { PERIOD_LABEL, percentOfGap } from '@/lib/challenge-draft';
import { useSession } from '@/lib/session';
import { addDaysIso } from '@/lib/review';
import { minutesKo } from '@/lib/time';
import { radius, space } from '@/lib/theme';
import { type ApiState, useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';
import { USER_TYPE_OPTIONS } from '@/lib/user-types';

// week: 이번 주 탭이 부른 GET /challenges — 틈 사용량은 위 숫자 타일이 같이 쓴다(#131)
const SHOW = 4;

export function WeekChallenges({ week, full = false }: { week: ApiState<ChallengesWeek>; full?: boolean }) {
  const c = usePalette();
  const { me } = useSession();
  const goals = useApi((signal) => getMonthlyGoals('current', signal)); // 6 이번 달 목표(#37) — 실패하면 칸만 숨김
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false); // 챌린지가 쌓이면 4개까지만, 나머지는 '모두 보기'(#131)
  const [err, setErr] = useState<string | null>(null);

  // 13번에서 만들고·고치고 돌아오면 다시(settings 와 같은 패턴). 처음 포커스는 useApi 가 이미 불렀다
  const focused = useRef(false);
  const { reload } = week;
  const reloadGoals = goals.reload;
  useFocusEffect(
    useCallback(() => {
      if (focused.current) {
        reload();
        reloadGoals();
      }
      focused.current = true;
    }, [reload, reloadGoals]),
  );

  if (!week.data) {
    // 401 은 위 틈 칸(getWeek)이 이미 1번으로 보낸다
    if (week.error instanceof ApiError && week.error.status === 401) return null;
    return <Loading error={week.error} onRetry={week.reload} />;
  }

  const d = week.data;
  const gap = d.gapMinutes;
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

  const sg = FEATURES.suggestion ? d.suggestion : null; // 덤(#139)
  const openSuggestion = () =>
    sg &&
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
    });

  return (
    <View style={styles.wrap}>
      {/* 1 틈 사용량은 이번 주 요약 카드에(#131) */}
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
        </Card>
      ) : null}

      {/* 2 목록 — 한 카드 안 줄(토스식, #131). 누르면 13번 수정. 맨 아래 '+ 챌린지 추가' */}
      <Card>
        <Text kind="sub" color="inkSub">
          {d.challenges.length ? `이번 주 챌린지 ${d.challenges.length}` : '이번 주 챌린지'}
        </Text>
        {(all || full ? d.challenges : d.challenges.slice(0, SHOW)).map((ch, i) => (
          <ChallengeRow
            key={ch.id}
            ch={ch}
            gap={gap}
            first={i === 0}
            goalName={FEATURES.monthlyGoals ? goals.data?.goals.find((g) => g.id === ch.myPeriod?.monthlyGoalId)?.sentence : undefined}
          />
        ))}
        {!full && d.challenges.length > SHOW ? (
          <Button kind="text" onPress={() => setAll((v) => !v)}>
            {all ? '접기' : `${d.challenges.length - SHOW}개 더 보기`}
          </Button>
        ) : null}
        {!d.challenges.length && recs.length ? (
          <>
            <Text kind="strong">첫 주예요. 이런 건 어때요?</Text>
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
        ) : null}
        {!d.challenges.length && !recs.length ? (
          <Text kind="sub" color="inkSub">
            아직 정한 챌린지가 없어요
          </Text>
        ) : null}
        {/* 3 앱 제안 1개(#35) — 목록 안 한 줄. 담기 = 13번을 채워 열기, ✕ = 이번 주엔 다시 안 뜸(이유 안 물음) */}
        {sg ? (
          <View style={[styles.suggest, { backgroundColor: c.soft }]}>
            <View style={styles.grow}>
              <Text kind="xs" color="accent">
                틈이 제안해요
              </Text>
              <Text kind="strong" numberOfLines={1}>
                {`${sg.name} ${sg.measure === 'time' && !sg.isHabit ? minutesKo(sg.target) : `${sg.target}회`}${sg.period === 'month' ? '(이번 달)' : ''}`}
              </Text>
            </View>
            <Button kind="text" onPress={openSuggestion}>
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
        <ListRow title="+ 챌린지 추가" accent onPress={() => router.push('/challenges/new')} />
        {/* 6 이번 달 목표(#37, 선택) · 지난주 돌아보기 — 같은 카드 맨 아래 줄 */}
        {FEATURES.monthlyGoals && goals.data ? (
          <ListRow
            title={`${monthLabel(goals.data.month)} 목표`}
            sub={
              goals.data.goals.length
                ? goals.data.goals.map((g) => (g.doneAt ? `${g.sentence} ✓` : g.sentence)).join(' · ')
                : undefined
            }
            right={goals.data.goals.length ? `${goals.data.goals.length}개` : '정하기'}
            onPress={() => router.push({ pathname: '/month', params: { month: goals.data?.month } })}
          />
        ) : null}
        {!d.firstWeek ? (
          <ListRow
            title="지난주 돌아보기"
            onPress={() => router.push({ pathname: '/review', params: { week: addDaysIso(d.weekStart, -7) } })}
          />
        ) : null}
        {err ? (
          <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
            {err}
          </Text>
        ) : null}
      </Card>

    </View>
  );
}

function targetShort(target: number, period: 'week' | 'month'): string {
  return `${PERIOD_LABEL[period]} ${target}`;
}

// 카드 한 줄: 이름 · 측정·기간·반복 · 카테고리 · 목표 · '틈의 n%'. 습관은 '틈 0분'. 목표 없으면 '이번 주 목표 정하기'
function ChallengeRow({
  ch,
  gap,
  goalName,
  first,
}: {
  ch: ChallengeCard;
  gap: number | null;
  goalName?: string;
  first: boolean;
}) {
  const p = ch.myPeriod;
  const target = p
    ? ch.measure === 'time'
      ? minutesKo(p.target)
      : ch.measure === 'count_min'
        ? `${p.target}회 · ${minutesKo(p.minSessionMinutes ?? 0)}+`
        : `${p.target}회`
    : null;
  const pct = gap && p && !ch.isHabit && ch.measure !== 'count' ? percentOfGap(ch.weekUseMinutes, gap) : null;
  // 설명은 기본(총 시간 · 이번 주 · 이어하기)과 다를 때만 짧게(#131, 11-07 도연 "설명 짧게")
  const tags = [
    ch.groupName,
    ch.isHabit ? '습관' : ch.measure !== 'time' ? '횟수' : null,
    ch.period === 'month' ? '이번 달' : null,
    ch.repeats ? null : '이번만',
    goalName ? `목표 · ${goalName}` : null,
    ch.carried ? `+${ch.measure === 'time' && !ch.isHabit ? minutesKo(ch.carried) : `${ch.carried}회`} 넘어옴` : null,
  ].filter(Boolean) as string[];
  return (
    <ListRow
      first={first}
      title={ch.name}
      sub={tags.length ? tags.join(' · ') : undefined}
      a11y={`${ch.name} ${target ? `목표 ${target}` : '목표 없음'}${pct !== null ? `, 틈의 ${Math.round(pct)}%` : ''}, 고치기`}
      right={
        <View style={styles.right}>
          <Text kind="sub" color={target ? 'ink' : 'accent'} num>
            {target ?? '목표 정하기'}
          </Text>
          {pct !== null ? (
            <Text kind="xs" color="teum" num>
              틈의 {Math.round(pct)}%
            </Text>
          ) : null}
        </View>
      }
      onPress={() => router.push({ pathname: '/challenges/new', params: { id: ch.id } })}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.m },
  suggest: { flexDirection: 'row', alignItems: 'center', gap: space.xs, borderRadius: radius.m, paddingLeft: space.m, paddingRight: space.s, paddingVertical: space.s },
  close: { minWidth: 36, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  right: { alignItems: 'flex-end' },
  grow: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
