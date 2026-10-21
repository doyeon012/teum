// 3 내 시간표 — GET·POST·PUT /v1/timetables + PATCH /me { mealsAsGap } (화면별데이터 3번, 설계 10-21).
// 이번 단계: 기본 생활 · 유형 칩 → 미리 채운 시트 · 고정 일정 목록 · 저장. 요일×시간 그리드(드래그)는 다음 단계.
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Chip, Loading, Pressable, Sheet, Text, TimeStepper, Warn } from '@/components/ui';
import {
  ApiError,
  type BlockInput,
  createTimetable,
  getTimetables,
  patchMe,
  type Timetable,
  updateTimetable,
} from '@/lib/api';
import { useSession } from '@/lib/session';
import { radius, space, text } from '@/lib/theme';
import {
  ALL_DAYS,
  type BasicLife,
  basicBlocks,
  DAY_NAMES,
  daysText,
  basicProblem,
  blockText,
  endAfter,
  findOverlap,
  firstOverlap,
  groupKey,
  type Group,
  groupFixed,
  type Meal,
  RESERVED_LABELS,
  span,
  splitTimetable,
} from '@/lib/timetable-draft';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';
import { PREVIEW_NOTE, type TimetableChip, USER_TYPE_OPTIONS } from '@/lib/user-types';

export default function TimetableScreen() {
  const c = usePalette();
  const { me } = useSession();
  const list = useApi((signal) => getTimetables(signal));
  // 세션(/me)도 기다린다 — 새로고침으로 바로 열면 목록이 먼저 와서, 식사 설정이 false 로 시작해 저장 때 조용히 꺼지던 버그(10-21 ego-lite)
  if (!list.data || !me) {
    return (
      <SafeAreaView style={[styles.screen, styles.pad, { backgroundColor: c.bg }]}>
        <Loading error={list.error} onRetry={list.reload} />
      </SafeAreaView>
    );
  }
  // ①은 시간표 하나(기본). 여러 개 ▾ 는 ④.
  return <Editor current={list.data.find((t) => t.isDefault)} />;
}

// 시트에 띄우는 내용. group 이 있으면 그 줄 고치기, 없으면 새로 넣기.
type Seed = { label: string; days: number[]; start: number; end: number; group?: Group; hint?: string };

function Editor({ current }: { current: Timetable | undefined }) {
  const c = usePalette();
  const { me, refresh } = useSession();
  const [init] = useState(() => splitTimetable(current));
  // 저장에 성공하면 새 id 로 바꾼다 — 다시 누르면 POST 를 또 하거나 보관된 옛 id 로 PUT(404) 하지 않게(리뷰 10-21)
  const [savedId, setSavedId] = useState(current?.id);
  const [basic, setBasic] = useState<BasicLife>(init.basic);
  const [fixed, setFixed] = useState<BlockInput[]>(init.fixed);
  const [mealsAsGap, setMealsAsGap] = useState(me?.mealsAsGap ?? false);
  const [seed, setSeed] = useState<Seed | null>(null);
  const [basicOpen, setBasicOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const types = me?.types ?? [];
  const chips = USER_TYPE_OPTIONS.filter((o) => types.includes(o.key)).flatMap((o) => o.timetableChips);
  const notes = types.map((k) => PREVIEW_NOTE[k]).filter((n): n is string => !!n);
  const groups = groupFixed(fixed);

  const openChip = (chip: TimetableChip) =>
    setSeed(
      chip.block
        ? { label: chip.label, days: chip.block.days, start: chip.block.startMin, end: chip.block.endMin }
        : {
            label: chip.label,
            days: [],
            start: 9 * 60,
            end: 10 * 60,
            hint: '요일마다 시간이 다르면 시간별로 나눠 넣어요',
          },
    );

  const applySeed = (blocks: BlockInput[], group?: Group) => {
    setFixed((prev) => [...prev.filter((b) => !group || groupKey(b) !== group.key), ...blocks]);
    setSeed(null);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    const blocks = [...basicBlocks(basic), ...fixed];
    // 시트에서 막지만, 저장 직전에 전체를 한 번 더 본다(겹침은 앱에서만 막는다 — 서버는 받아 줌)
    const pair = firstOverlap(blocks);
    if (pair) {
      setError(`겹치는 일정이 있어요: ${blockText(pair[0])} · ${blockText(pair[1])}`);
      setBusy(false);
      return;
    }
    try {
      // 식사 설정을 먼저 — 여러 번 보내도 결과가 같아서, 중간에 실패해 다시 눌러도 안전하다
      if (me && mealsAsGap !== me.mealsAsGap) await patchMe({ mealsAsGap });
      const saved = savedId ? await updateTimetable(savedId, { blocks }) : await createTimetable({ blocks });
      setSavedId(saved.id);
      await refresh(); // 세션의 hasTimetable 을 갱신해야 1번이 다시 여기로 보내지 않는다
      router.replace('/');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '저장하지 못했어요. 다시 시도해 주세요');
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text kind="hero">내 시간표</Text>
        <Text color="inkSub">매주 반복되는 시간을 한 번 넣어요. 근무·수업처럼 고를 수 없는 것만요.</Text>

        <Card>
          <Text kind="xs" color="inkSub">
            기본 생활
          </Text>
          <Pressable onPress={() => setBasicOpen(true)} accessibilityRole="button" style={styles.rowBtn}>
            <View style={styles.grow}>
              <Text kind="strong">잠 {span(basic.sleepStart, endAfter(basic.sleepStart, basic.wake))}</Text>
              <Text kind="sub" color="inkSub">
                {basic.meals.map((m) => `${m.label} ${span(m.start, m.end)}`).join(' · ')}
              </Text>
              <Text kind="sub" color="inkSub">
                일어나서 준비 30분 · 매일 같음
              </Text>
            </View>
            <Text kind="strong" color="accent">
              고치기
            </Text>
          </Pressable>
          <View style={styles.chips}>
            <Chip label="식사도 틈으로 치기" on={mealsAsGap} onPress={() => setMealsAsGap((v) => !v)} />
          </View>
          <Text kind="xs" color="inkSub">
            밥 먹으며 책 읽는 사람은 켜요
          </Text>
        </Card>

        <Card>
          <Text kind="xs" color="inkSub">
            고정 일정
          </Text>
          <View style={styles.chips}>
            {chips.map((chip) => (
              <Chip key={chip.label} label={`+ ${chip.label}`} onPress={() => openChip(chip)} />
            ))}
            <Chip label="+ 직접" onPress={() => setSeed({ label: '', days: [], start: 9 * 60, end: 10 * 60 })} />
          </View>
          {notes.map((n) => (
            <Text key={n} kind="sub" color="inkSub">
              {n}
            </Text>
          ))}
          {groups.length === 0 ? (
            <Text kind="sub" color="inkSub" style={styles.gapTop}>
              아직 없어요. 출퇴근은 넣지 않아요 — 그게 틈이에요. 헬스·독서처럼 고르는 건 챌린지로.
            </Text>
          ) : (
            groups.map((g) => (
              <Pressable
                key={g.key}
                onPress={() =>
                  setSeed({ label: g.label, days: g.days, start: g.startMin, end: g.endMin % 1440, group: g })
                }
                accessibilityRole="button"
                accessibilityHint="눌러서 고치거나 지워요"
                style={[styles.rowBtn, styles.item, { borderColor: c.line }]}
              >
                <View style={styles.grow}>
                  <Text kind="strong">{g.label}</Text>
                  <Text kind="sub" color="inkSub" num>
                    {daysText(g.days)} · {span(g.startMin, g.endMin)}
                  </Text>
                </View>
                <Text kind="sub" color="accent">
                  고치기
                </Text>
              </Pressable>
            ))
          )}
        </Card>

        <View accessibilityLiveRegion="polite" aria-live="polite">
          {error ? <Warn>{error}</Warn> : null}
        </View>
      </ScrollView>

      <View style={styles.actions}>
        <Button onPress={() => void save()} busy={busy}>
          이 시간표로 저장
        </Button>
      </View>

      {seed ? (
        <BlockSheet
          seed={seed}
          others={[...basicBlocks(basic), ...fixed.filter((b) => !seed.group || groupKey(b) !== seed.group.key)]}
          onClose={() => setSeed(null)}
          onApply={(blocks) => applySeed(blocks, seed.group)}
        />
      ) : null}
      {basicOpen ? (
        <BasicSheet
          value={basic}
          fixed={fixed}
          onClose={() => setBasicOpen(false)}
          onApply={(b) => {
            setBasic(b);
            setBasicOpen(false);
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

// 고정 일정 하나 넣기·고치기. 지우기는 2단계("한 번 더 누르면 지워요", UI방향 Sheet).
function BlockSheet({
  seed,
  others,
  onClose,
  onApply,
}: {
  seed: Seed;
  others: BlockInput[];
  onClose: () => void;
  onApply: (blocks: BlockInput[]) => void;
}) {
  const c = usePalette();
  const [label, setLabel] = useState(seed.label);
  const [days, setDays] = useState<number[]>(seed.days);
  const [start, setStart] = useState(seed.start);
  const [end, setEnd] = useState(seed.end);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const endMin = endAfter(start, end);
  const blocks: BlockInput[] = days.map((weekday) => ({
    weekday,
    startMin: start,
    endMin,
    kind: 'fixed',
    label: label.trim(),
  }));
  const clash = findOverlap(blocks, others);
  const problem =
    label.trim() === ''
      ? '이름을 적어 주세요'
      : RESERVED_LABELS.includes(label.trim())
        ? `'${label.trim()}'은 기본 생활 이름이에요. 다른 이름을 써 주세요`
        : days.length === 0
          ? '요일을 하나 이상 골라 주세요'
          : clash
            ? `겹치는 일정이 있어요: ${blockText(clash)}`
            : null;
  const toggleDay = (d: number) => setDays((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d].sort()));

  return (
    <Sheet
      open
      onClose={onClose}
      title={seed.group ? '고정 일정 고치기' : '고정 일정 넣기'}
      footer={
        <View style={styles.footer}>
          {/* 경고는 버튼 바로 위 — 내용이 길어 스크롤돼도 왜 버튼이 꺼졌는지 보이게(10-21 ego-lite) */}
          <View accessibilityLiveRegion="polite" aria-live="polite">
            {problem && (label.trim() !== '' || clash) ? <Warn>{problem}</Warn> : null}
          </View>
          <View style={styles.sheetActions}>
            {seed.group ? (
              <Button kind="text" onPress={() => (confirmDelete ? onApply([]) : setConfirmDelete(true))}>
                {confirmDelete ? '한 번 더 누르면 지워요' : '지우기'}
              </Button>
            ) : null}
            <Button onPress={() => onApply(blocks)} disabled={!!problem} style={styles.grow}>
              {seed.group ? '고치기' : '넣기'}
            </Button>
          </View>
        </View>
      }
    >
      <View style={styles.field}>
        <Text kind="sub" color="inkSub" nativeID="block-label">
          이름
        </Text>
        <TextInput
          value={label}
          onChangeText={setLabel}
          placeholder="예: 근무, 수업, 교회…"
          placeholderTextColor={c.inkSub}
          maxLength={20}
          autoComplete="off"
          autoCorrect={false}
          returnKeyType="done"
          accessibilityLabelledBy="block-label"
          style={[
            styles.input,
            text.body,
            styles.inputSize,
            { color: c.ink, backgroundColor: c.surface, borderColor: c.track },
          ]}
        />
      </View>
      <View style={styles.field}>
        <Text kind="sub" color="inkSub">
          요일
        </Text>
        <View style={styles.days}>
          {ALL_DAYS.map((d) => (
            <Chip key={d} label={DAY_NAMES[d]} on={days.includes(d)} onPress={() => toggleDay(d)} style={styles.day} />
          ))}
        </View>
      </View>
      <TimeStepper label="시작" value={start} onChange={setStart} />
      <TimeStepper label="끝" value={end} onChange={setEnd} hint={endMin > 1440 ? '다음 날' : undefined} />
      {seed.hint ? (
        <Text kind="sub" color="inkSub">
          {seed.hint}
        </Text>
      ) : null}
    </Sheet>
  );
}

// 잠·식사 시각. 7일 모두 같은 값(요일마다 다르면 다음 단계 그리드에서).
function BasicSheet({
  value,
  fixed,
  onClose,
  onApply,
}: {
  value: BasicLife;
  fixed: BlockInput[];
  onClose: () => void;
  onApply: (b: BasicLife) => void;
}) {
  const [b, setB] = useState(value);
  const pair = basicProblem(b) ? null : firstOverlap([...basicBlocks(b), ...fixed]);
  const problem =
    basicProblem(b) ?? (pair ? `겹치는 일정이 있어요: ${blockText(pair[0])} · ${blockText(pair[1])}` : null);
  const setMeal = (i: number, patch: Partial<Meal>) =>
    setB((p) => ({ ...p, meals: p.meals.map((m, j) => (j === i ? { ...m, ...patch } : m)) }));
  return (
    <Sheet
      open
      onClose={onClose}
      title="기본 생활"
      footer={
        <View style={styles.footer}>
          <View accessibilityLiveRegion="polite" aria-live="polite">
            {problem ? <Warn>{problem}</Warn> : null}
          </View>
          <Button onPress={() => onApply(b)} disabled={!!problem} style={styles.sheetButton}>
            적용
          </Button>
        </View>
      }
    >
      <TimeStepper label="잠드는 시각" value={b.sleepStart} onChange={(v) => setB((p) => ({ ...p, sleepStart: v }))} />
      <TimeStepper
        label="일어나는 시각"
        value={b.wake}
        onChange={(v) => setB((p) => ({ ...p, wake: v }))}
        hint="준비 30분은 이 뒤로"
      />
      {b.meals.map((m, i) => (
        <View key={m.label} style={styles.field}>
          <Text kind="strong">{m.label}</Text>
          <TimeStepper label="시작" value={m.start} onChange={(v) => setMeal(i, { start: v })} />
          <TimeStepper label="끝" value={m.end} onChange={(v) => setMeal(i, { end: v })} />
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.xl - 4, paddingTop: space.xl },
  scroll: { paddingHorizontal: space.xl - 4, paddingTop: space.xl, paddingBottom: space.xxl, gap: space.m },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, marginTop: space.xs },
  days: { flexDirection: 'row', gap: space.xs },
  // 7칸이 320 폭에서도 한 줄에 (칸 높이 44는 유지)
  day: { flex: 1, paddingHorizontal: 0, alignItems: 'center' },
  rowBtn: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 44 },
  item: { borderTopWidth: 1, paddingTop: space.m, marginTop: space.xs },
  grow: { flex: 1 },
  gapTop: { marginTop: space.xs },
  field: { gap: space.s },
  // 16 미만이면 iOS 웹에서 입력칸 누를 때 화면이 확대된다 (mobile-native)
  inputSize: { fontSize: 16 },
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    minHeight: 48,
  },
  actions: { padding: space.l, paddingBottom: space.xl },
  footer: { gap: space.s },
  sheetActions: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  sheetButton: { alignSelf: 'stretch' },
});
