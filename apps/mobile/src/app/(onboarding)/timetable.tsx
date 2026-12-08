// 3 내 시간표 — GET·POST·PUT /v1/timetables + PATCH /me { mealsAsGap } (화면별데이터 3번, 설계 10-21).
// 위쪽(기본 생활 한 줄 · 칩 한 줄 · 안내 한 줄)은 고정, 그 아래 요일×시간 그리드만 스크롤, 저장은 맨 아래(grill 10-21).
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SetupSteps } from '@/components/setup-steps';
import { TimetableGrid } from '@/components/timetable-grid';
import { TimetableListSheet } from '@/components/timetable-list-sheet';
import { ShiftCodesSheet } from '@/components/shift-codes-sheet';
import { Button, Chip, Loading, Pressable, ScreenHeader, Sheet, Text, TimeStepper, Toast, Warn } from '@/components/ui';
import {
  ApiError,
  type BlockInput,
  createTimetable,
  getShiftCodes,
  getTimetables,
  patchMe,
  previewGap,
  type Timetable,
  updateTimetable,
} from '@/lib/api';
import { FEATURES } from '@/lib/features';
import { useSession } from '@/lib/session';
import { radius, space } from '@/lib/theme';
import {
  ALL_DAYS,
  type BasicLife,
  basicBlocks,
  DAY_NAMES,
  DEFAULT_BASIC,
  basicProblem,
  blockText,
  clock,
  endAfter,
  findOverlap,
  firstOverlap,
  type Meal,
  PREP_LABEL,
  PREP_MIN,
  RESERVED_LABELS,
  OFF_LABEL,
  REST_LABEL,
  type Rest,
  span,
  splitTimetable,
} from '@/lib/timetable-draft';
import { moveClash, sameDays, sheetBlocks } from '@/lib/timetable-grid';
import {
  copyDay,
  isMove,
  DAY_PRESETS,
  DEFAULT_LABEL,
  lostBy,
  mine,
  moveKind,
  parseRecent,
  presetOf,
  pushRecent,
  type Recent,
} from '@/lib/timetable-quick';
import { kvDelete, kvGet, kvSet } from '@/lib/kv';
import { minutesKo } from '@/lib/time';
import { TimeRangePick } from '@/components/time-range-pick';
import { useApi } from '@/lib/use-api';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { usePalette } from '@/lib/use-palette';
import { typeBlocks } from '@/lib/user-types';

// 최근에 넣은 것 — 계정마다 따로(#165 한 바퀴 — 같은 기기에서 다른 계정으로 들어가면 앞 사람 일정이 보였음)
const recentKey = (userId: string | undefined) => `teum.timetable.recent.${userId ?? 'anon'}`;

export default function TimetableScreen() {
  const c = usePalette();
  const { me } = useSession();
  const list = useApi((signal) => getTimetables(signal));
  // 고치는 시간표(#32) — ?id= 로 고름, 없으면 기본. 목록 시트에서 고르면 그 시간표로 다시 그린다
  const params = useLocalSearchParams<{ id?: string }>();
  const [pickedId, setPickedId] = useState<string | undefined>(params.id);
  const [listOpen, setListOpen] = useState(false);
  // 세션(/me)도 기다린다 — 새로고침으로 바로 열면 목록이 먼저 와서, 식사 설정이 false 로 시작해 저장 때 조용히 꺼지던 버그(10-21 ego-lite)
  if (!list.data || !me) {
    return (
      <SafeAreaView style={[styles.screen, styles.pad, { backgroundColor: c.bg }]}>
        <Loading error={list.error} onRetry={list.reload} />
      </SafeAreaView>
    );
  }
  const all = list.data;
  const current = all.find((t) => t.id === pickedId) ?? all.find((t) => t.isDefault);
  return (
    <>
      <Editor
        key={current?.id ?? 'new'}
        current={current}
        onOpenList={FEATURES.multiTimetable && all.length ? () => setListOpen(true) : undefined}
      />
      {listOpen ? (
        <TimetableListSheet
          timetables={all}
          currentId={current?.id}
          onPick={(id) => {
            setPickedId(id);
            setListOpen(false);
          }}
          onChanged={(id) => {
            if (id) setPickedId(id);
            list.reload();
          }}
          onClose={() => setListOpen(false)}
        />
      ) : null}
    </>
  );
}

// 시트에 띄우는 내용. index 가 있으면 그 한 줄(그 요일만) 고치기, 없으면 새로 넣기.
// locked = 고칠 때 켜진 채 잠그는 요일(그 요일 + 같은 일정이 이미 있는 요일, grill Q13).
type Seed = {
  label: string;
  kind?: 'fixed' | 'commute'; // 없으면 fixed
  days: number[];
  start: number;
  end: number;
  index?: number;
  locked?: number[];
  hint?: string;
};

function Editor({ current, onOpenList }: { current: Timetable | undefined; onOpenList?: () => void }) {
  const c = usePalette();
  const { me, refresh } = useSession();
  // 처음이면 고른 유형의 기본 일정(근무 09–18 …)을 깔아 둔다(11-13 #165 — 유형 칩 대신)
  const [init] = useState(() => {
    const t = splitTimetable(current);
    return current || t.fixed.length ? t : { ...t, fixed: typeBlocks(me?.types ?? []) };
  });
  // 저장에 성공하면 새 id 로 바꾼다 — 다시 누르면 POST 를 또 하거나 보관된 옛 id 로 PUT(404) 하지 않게(리뷰 10-21)
  const [savedId, setSavedId] = useState(current?.id);
  const [basic, setBasic] = useState<BasicLife>(init.basic);
  const [fixed, setFixed] = useState<BlockInput[]>(init.fixed);
  const [mealsAsGap, setMealsAsGap] = useState(me?.mealsAsGap ?? false);
  const [seed, setSeed] = useState<Seed | null>(null);
  const [copyFrom, setCopyFrom] = useState<number | null>(null); // 요일 머리 → 하루 통째 복사(#164)
  // 최근에 넣은 것(#164) — 이 기기 · 이 계정에만 4개. 예전 공용 키는 지운다
  const [recent, setRecent] = useState<Recent[]>(() => {
    kvDelete('teum.timetable.recent');
    return parseRecent(kvGet(recentKey(me?.id)));
  });
  const [basicOpen, setBasicOpen] = useState(false);
  const [codesOpen, setCodesOpen] = useState(false); // 교대 근무 코드(#31)
  const codes = useApi((signal) => getShiftCodes(signal));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 블록 끌기 뒤 토스트(#169) — 옮겼으면 되돌리기, 겹치면 이유만. n = 같은 글이 연달아 와도 다시 띄우게
  const [moved, setMoved] = useState<{ text: string; undo?: () => void; copy?: BlockInput; n: number } | null>(null);
  const [actionsH, setActionsH] = useState(0);
  // 고치다 나갈 때 '저장할까요?'(#158) — 처음 값과 지금 값을 한 줄로 비교. 저장한 뒤엔 그 값이 새 기준
  const [snap0, setSnap0] = useState(() => JSON.stringify([init.basic, init.fixed, me?.mealsAsGap ?? false]));
  const snap = JSON.stringify([basic, fixed, mealsAsGap]);

  const types = me?.types ?? [];
  // 안내는 처음 한 번 틈이 뭔지만(11-13 #165 도연 '설명 필요 없고')
  const hint = !current ? '일정과 잠을 빼고 남는 시간이 틈이에요' : null;
  const basicList = useMemo(() => basicBlocks(basic), [basic]);

  const editFixed = (index: number) => {
    const b = fixed[index];
    setSeed({
      label: b.label,
      kind: b.kind === 'commute' ? 'commute' : 'fixed',
      days: [b.weekday],
      start: b.startMin,
      end: b.endMin,
      index,
      locked: [b.weekday, ...sameDays(fixed, index)],
    });
  };

  // 그리드에서 끌어 놓은 블록(#169). 그리드가 미리 보여 준 겹침을 여기서 한 번 더 — 겹치면 원래 자리 그대로 + 무엇과.
  // 되돌리기는 그 블록 하나만(사이에 다른 걸 고쳤어도 그건 남는다).
  const moveBlock = (index: number, next: BlockInput, mode: 'move' | 'resize') => {
    const before = fixed[index];
    const n = Date.now();
    const clash = moveClash(basicList, fixed, index, next);
    if (clash) return setMoved({ text: `겹쳐서 원래 자리로 — ${blockText(clash)}`, n });
    setFixed((prev) => prev.map((b, i) => (i === index ? next : b)));
    const what = `${DAY_NAMES[next.weekday]} ${next.label} ${span(next.startMin, next.endMin)}`;
    setMoved({
      text: mode === 'move' ? `${what}로 옮김` : `${what}로 ${next.endMin > before.endMin ? '늘림' : '줄임'}`,
      undo: () => setFixed((prev) => prev.map((b) => (b === next ? before : b))),
      // 끌어 옮긴 뒤 '복사' = 원래 자리에도 다시 둔다(11-16 도연 '드래그로 복붙 안 되나'). 원래 자리와 겹치면 못 함
      copy: mode === 'move' ? before : undefined,
      n,
    });
  };

  const applySeed = (blocks: BlockInput[], index?: number) => {
    setFixed((prev) => [...prev.filter((_, i) => i !== index), ...blocks]);
    // 새로 넣은 것만 '최근'에(고치기 · 지우기는 아님)
    if (index === undefined && blocks.length) {
      const b0 = blocks[0];
      const next = pushRecent(recent, {
        label: b0.label,
        days: blocks.map((b) => b.weekday),
        start: b0.startMin,
        end: b0.endMin,
        kind: b0.kind === 'commute' ? 'commute' : 'fixed',
      });
      setRecent(next);
      kvSet(recentKey(me?.id), JSON.stringify(next));
    }
    setSeed(null);
  };

  // 저장 버튼의 "틈 26시간" — 고칠 때마다 0.4초 뒤 서버에 미리보기(grill Q13). 실패하면 숫자만 빼고 저장은 그대로.
  const [gapMin, setGapMin] = useState<number | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    const t = setTimeout(() => {
      previewGap({ blocks: [...basicList, ...fixed], mealsAsGap }, ac.signal)
        .then((g) => {
          if (!ac.signal.aborted) setGapMin(g.gapMinutes);
        })
        .catch(() => {
          if (!ac.signal.aborted) setGapMin(null);
        });
    }, 400);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [basicList, fixed, mealsAsGap]);

  // 저장만(이동 없음) — 나가기 확인의 '저장하고 나가기'도 이걸 부르고, 이동은 확인 창이 막혔던 곳으로
  const persist = async (): Promise<boolean> => {
    setBusy(true);
    setError(null);
    const blocks = [...basicList, ...fixed];
    // 시트에서 막지만, 저장 직전에 전체를 한 번 더 본다(겹침은 앱에서만 막는다 — 서버는 받아 줌)
    const pair = firstOverlap(blocks);
    if (pair) {
      setError(`겹침: ${blockText(pair[0])} · ${blockText(pair[1])}`);
      setBusy(false);
      return false;
    }
    try {
      // 식사 설정을 먼저 — 여러 번 보내도 결과가 같아서, 중간에 실패해 다시 눌러도 안전하다
      if (me && mealsAsGap !== me.mealsAsGap) await patchMe({ mealsAsGap });
      const saved = savedId ? await updateTimetable(savedId, { blocks }) : await createTimetable({ blocks });
      setSavedId(saved.id);
      await refresh(); // 세션의 hasTimetable 을 갱신해야 1번이 다시 여기로 보내지 않는다
      setSnap0(snap);
      setBusy(false);
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '저장 실패');
      setBusy(false);
      return false;
    }
  };
  const guard = useLeaveGuard({ dirty: snap !== snap0, onSave: persist });
  const save = async () => {
    if (!(await persist())) return;
    // 설정(18번)·6번에서 열었으면 그 화면으로, 처음 넣는 거면(1번이 Redirect 로 보냄 → 뒤가 없음) 이번 주 틈으로
    guard.allow(() => {
      if (router.canGoBack()) router.back();
      else router.replace(Platform.OS === 'web' ? '/week' : { pathname: '/notify', params: { first: '1' } }); // 앱은 처음 한 번 5번 알림 받기(#28)
    });
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <View style={styles.top}>
        {/* 처음 설정 2/2(#165 첫인상) — 유형 화면에서 이어짐. 이미 시간표가 있으면(고치기) 안 보임 */}
        {!current ? <SetupSteps step={1} /> : null}
        {/* 고치러 들어왔으면 뒤로(취소) — 바꾼 게 있으면 나가기 전에 묻는다(useLeaveGuard). 처음 설정엔 없음(11-12 도연 '취소 버튼이 없네') */}
        <ScreenHeader
          title="내 시간표"
          back={current ? { fallback: '/settings', label: '취소' } : undefined}
          right={
            onOpenList && current ? (
              <Pressable
                onPress={onOpenList}
                accessibilityRole="button"
                accessibilityLabel={`지금 ${current.name}${current.isDefault ? '(기본)' : ''}, 시간표 목록 열기`}
                style={[styles.rowBtn, styles.pick, { backgroundColor: c.surface }]}
              >
                <Text kind="strong" numberOfLines={1} style={styles.pickName}>
                  {current.name}
                </Text>
                <Text kind="sub" color="accent">
                  ▾
                </Text>
              </Pressable>
            ) : null
          }
        />
        {/* 기본 생활 한 줄 + 오른쪽 작은 버튼(11-13 #165 — 유형 · 출퇴근 칩 줄을 빼고 '+ 넣기'만 여기로). 그리드가 그만큼 커진다 */}
        <View style={styles.barRow}>
          <Pressable
            onPress={() => setBasicOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`기본 생활: 잠 ${span(basic.sleepStart, endAfter(basic.sleepStart, basic.wake))}${basic.meals.length ? ', 식사' : ''}, 준비 30분. 고치기`}
            style={[styles.rowBtn, styles.basicRow, { backgroundColor: c.surface }]}
          >
            <Text kind="sub" num style={styles.grow} numberOfLines={1}>
              {/* 한 줄에 맞추려고 '다음 날'은 뺀다 — 잠은 밤→아침이라 읽힘(320 폭 10-21 ego-lite) */}잠{' '}
              {clock(basic.sleepStart)}–{clock(basic.wake)}
              {/* 끼니를 다 끄면 '식사'도 뺀다(리뷰 10-23) */}
              {basic.meals.length ? ' · 식사' : ''} · 준비 30분
            </Text>
            <Text kind="sub" color="accent" style={styles.strong}>
              고치기
            </Text>
          </Pressable>
          {/* 교대근무 유형이거나 코드가 있으면 — 근무 시각은 코드로, 매주 근무표는 6번에서(#31) */}
          {types.includes('shift') || (codes.data?.length ?? 0) > 0 ? (
            <Pressable
              onPress={() => setCodesOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={codes.data?.length ? `근무 코드 ${codes.data.length}개` : '근무 코드'}
              style={[styles.rowBtn, styles.addBtn, { backgroundColor: c.surface }]}
            >
              <Text kind="sub" style={styles.strong}>
                코드
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => setSeed({ label: '', days: [], start: 19 * 60, end: 20 * 60 })}
            accessibilityRole="button"
            accessibilityLabel="일정 넣기"
            style={[styles.rowBtn, styles.addBtn, { backgroundColor: c.surface }]}
          >
            <Text kind="sub" color="accent" style={styles.strong}>
              + 넣기
            </Text>
          </Pressable>
        </View>
      </View>
      {hint ? (
        <Text kind="xs" color="inkSub" style={styles.hint}>
          {hint}
        </Text>
      ) : null}

      <View style={[styles.grid, { backgroundColor: c.surface }]}>
        <TimetableGrid
          basic={basicList}
          fixed={fixed}
          wake={basic.wake}
          onCreate={(day, start, end) => setSeed({ label: '', days: [day], start, end })}
          onDayPress={setCopyFrom}
          onEditFixed={editFixed}
          onEditBasic={() => setBasicOpen(true)}
          onMove={moveBlock}
        />
      </View>

      <View style={styles.actions} onLayout={(e) => setActionsH(e.nativeEvent.layout.height)}>
        <View accessibilityLiveRegion="polite" aria-live="polite">
          {error ? <Warn>{error}</Warn> : null}
        </View>
        <Button onPress={() => void save()} busy={busy}>
          {gapMin === null ? '이 시간표로 저장' : `이 시간표로 저장 · 틈 ${minutesKo(gapMin)}`}
        </Button>
      </View>

      {copyFrom !== null ? (
        <DayCopySheet
          from={copyFrom}
          fixed={fixed}
          basic={basicList}
          onClose={() => setCopyFrom(null)}
          onApply={(next) => {
            setFixed(next);
            setCopyFrom(null);
          }}
        />
      ) : null}
      {seed ? (
        <BlockSheet
          seed={seed}
          others={[...basicList, ...fixed.filter((_, i) => i !== seed.index)]}
          recent={recent}
          onClose={() => setSeed(null)}
          onApply={(blocks) => applySeed(blocks, seed.index)}
        />
      ) : null}
      {codesOpen && codes.data ? (
        <ShiftCodesSheet
          initial={codes.data}
          onClose={() => setCodesOpen(false)}
          onSaved={() => {
            setCodesOpen(false);
            codes.reload();
          }}
        />
      ) : null}
      {basicOpen ? (
        <BasicSheet
          value={basic}
          mealsAsGap={mealsAsGap}
          fixed={fixed}
          onClose={() => setBasicOpen(false)}
          onApply={(b, gap) => {
            setBasic(b);
            setMealsAsGap(gap);
            setBasicOpen(false);
          }}
        />
      ) : null}
      <Toast
        message={moved?.text ?? null}
        nonce={moved ? String(moved.n) : null}
        action={moved?.undo ? '되돌리기' : undefined}
        onAction={() => {
          moved?.undo?.();
          setMoved(null);
        }}
        action2={moved?.copy ? '복사' : undefined}
        onAction2={() => {
          const orig = moved?.copy;
          if (!orig) return setMoved(null);
          const clashWith = findOverlap([orig], [...basicList, ...fixed]);
          if (clashWith) return setMoved({ text: `겹쳐서 복사 못 함 — ${blockText(clashWith)}`, n: Date.now() });
          setFixed((prev) => [...prev, orig]);
          setMoved(null);
        }}
        onDismiss={() => setMoved(null)}
        bottom={actionsH + space.s}
      />
      {guard.dialog}
    </SafeAreaView>
  );
}

// 일정 하나 넣기·고치기(#164 시간표 v3 → 11-18 시안): 머리 = 취소 · 제목 · '넣기' 글자 버튼(아래 큰 버튼 뺌, 도연 '넣기 버튼 넘 커').
// 넣기 순서 = 이름(큰 밑줄 칸 + 작은 칩: 최근에 넣은 것 · 자주 쓰는 이름) → 요일 동그라미 7개 → 시각(큰 글자 + 10분 칸).
// '매일 · 평일' 묶음 칩은 뺌(도연 '공간만 차지') — 동그라미를 바로 누른다. 칸 이름(요일 · 시간)도 뺌, 보면 안다.
// 고칠 땐 시간 → 이름 → 접힌 '다른 요일에도 넣기'(11-12, 켜면 거기에도 넣는다 = 복사). 지우기는 2단계("한 번 더 눌러 지우기").
// 운동 · 공부는 일정이 아니라 챌린지(틈에 계획으로 넣는다) — 칩에서 뺌. 출근 · 퇴근은 '이동 중 틈으로 쓰기' 칸이 따라 나온다(12-08 #209)
const NAME_PICKS = ['근무', '수업', '출근', '퇴근', '약속'];
function BlockSheet({
  seed,
  others,
  recent,
  onClose,
  onApply,
}: {
  seed: Seed;
  others: BlockInput[];
  recent: Recent[];
  onClose: () => void;
  onApply: (blocks: BlockInput[]) => void;
}) {
  const c = usePalette();
  const [label, setLabel] = useState(seed.label);
  const [days, setDays] = useState<number[]>(seed.days);
  const [start, setStart] = useState(seed.start);
  const [end, setEnd] = useState(() => endAfter(seed.start, seed.end));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [moreDays, setMoreDays] = useState(false); // 고치기: 다른 요일에도 넣기 펼침
  const editing = seed.index !== undefined;
  const locked = seed.locked ?? [];
  const commute = seed.kind === 'commute';
  const [asGap, setAsGap] = useState(commute); // 이동 중 틈으로 쓰기 — 처음 값 꺼짐(고정)

  const name = label.trim() || (commute ? seed.label : DEFAULT_LABEL);
  const move = isMove(name, seed.kind);
  const blocks = sheetBlocks(days, locked, editing ? seed.days[0] : null, {
    startMin: start,
    endMin: end,
    kind: moveKind(name, asGap, seed.kind),
    label: name,
  });
  const clash = findOverlap(blocks, others);
  const problem = clash
    ? `겹침: ${blockText(clash)}`
    : RESERVED_LABELS.includes(name)
      ? `'${name}'은 기본 생활 이름 · 다른 이름으로`
      : null;
  const noDays = days.length === 0; // 경고 대신 머리 버튼을 끈다 — 열자마자 혼내지 않게
  const toggleDay = (d: number) => setDays((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d].sort()));
  // 이름 칩: 최근에 넣은 것(누르면 요일 · 시각까지) 먼저, 남는 자리는 자주 쓰는 이름(이름만). 출퇴근은 이름이 정해져 있어 없음
  const recents = editing || commute ? [] : recent;
  const picks = editing || commute ? [] : NAME_PICKS.filter((n) => !recents.some((r) => r.label === n));
  const chips = [
    ...recents.map((r) => ({ key: `r${r.label}${r.days.join('')}${r.start}`, label: r.label, recent: r })),
    ...picks.map((n) => ({ key: `n${n}`, label: n, recent: null as Recent | null })),
  ].slice(0, 5);

  const timeField = (
    <TimeRangePick
      start={start}
      end={end}
      onChange={(s2, e2) => {
        setStart(s2);
        setEnd(e2);
      }}
    />
  );
  const nameField = (
    <View style={styles.field}>
      <TextInput
        value={label}
        onChangeText={setLabel}
        placeholder={commute ? seed.label : '이름 (예: 근무, 수업)'}
        placeholderTextColor={c.inkSub}
        maxLength={20}
        autoComplete="off"
        autoCorrect={false}
        returnKeyType="done"
        accessibilityLabel="이름"
        style={[styles.nameInput, { color: c.ink, borderBottomColor: c.line }]}
      />
      {chips.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recent}>
          {chips.map((x) => (
            <Chip
              key={x.key}
              small
              label={x.label}
              on={label.trim() === x.label}
              onPress={() => {
                setLabel(x.label === DEFAULT_LABEL ? '' : x.label);
                if (!x.recent) return;
                setDays([...x.recent.days].sort());
                setStart(x.recent.start);
                setEnd(x.recent.end);
              }}
            />
          ))}
        </ScrollView>
      ) : null}
      {move ? (
        <View style={styles.moveRow}>
          <Chip small label="이동 중 틈으로 쓰기" on={asGap} onPress={() => setAsGap((v) => !v)} />
        </View>
      ) : null}
    </View>
  );
  // 요일 동그라미 7개 — 고치는 요일 · 잠긴 요일은 켜진 채 못 누름
  const dayCircles = (
    <View style={styles.dayRow}>
      {ALL_DAYS.map((d) => {
        const fixedOn = (editing && d === seed.days[0]) || locked.includes(d);
        const on = fixedOn || days.includes(d);
        return (
          <Pressable
            key={d}
            onPress={fixedOn ? undefined : () => toggleDay(d)}
            disabled={fixedOn}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled: fixedOn }}
            aria-checked={on}
            accessibilityLabel={`${DAY_NAMES[d]}요일`}
            style={[styles.dayCircle, { backgroundColor: on ? c.ink : c.soft }, fixedOn && styles.dimDay]}
          >
            <Text kind="strong" color={on ? 'onAccent' : 'inkSub'} style={styles.strong}>
              {DAY_NAMES[d]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <Sheet
      open
      onClose={onClose}
      title={editing ? `${DAY_NAMES[seed.days[0]]}요일 일정` : commute ? '출퇴근 넣기' : '일정 넣기'}
      action={{
        label: editing ? '저장' : '넣기',
        onPress: () => onApply(blocks),
        disabled: !!problem || noDays,
      }}
      footer={
        problem || editing ? (
          <View style={styles.footer}>
            {/* 경고는 아래 — 내용이 길어 스크롤돼도 왜 '넣기'가 꺼졌는지 보이게(10-21 ego-lite) */}
            <View accessibilityLiveRegion="polite" aria-live="polite">
              {problem ? <Warn>{problem}</Warn> : null}
            </View>
            {editing ? (
              <Button
                kind="text"
                small
                onPress={() => (confirmDelete ? onApply([]) : setConfirmDelete(true))}
                style={styles.center}
              >
                {confirmDelete ? '한 번 더 눌러 지우기' : '지우기'}
              </Button>
            ) : null}
          </View>
        ) : undefined
      }
    >
      {editing ? (
        <>
          {timeField}
          {nameField}
          {/* 고치기는 그 요일 하나가 기본 — 다른 요일에 복사는 접어 둔다(11-12 도연 '너무 많은 내용을 와다다') */}
          <View style={styles.field}>
            <Pressable
              onPress={() => setMoreDays((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: moreDays }}
              style={styles.fieldHead}
            >
              <Text kind="sub" color="inkSub">
                다른 요일에도 넣기
              </Text>
              <Text kind="sub" color="inkSub" aria-hidden>
                {moreDays ? '▴' : '▾'}
              </Text>
            </Pressable>
            {moreDays ? dayCircles : null}
          </View>
        </>
      ) : (
        <>
          {nameField}
          {dayCircles}
          {timeField}
        </>
      )}
      {seed.hint ? (
        <Text kind="sub" color="inkSub">
          {seed.hint}
        </Text>
      ) : null}
    </Sheet>
  );
}

// 하루 통째로 복사(#164, 도연 "월요일 거 그대로 복사") — 요일 머리를 누르면. 고른 요일의 내 일정은 이걸로 바뀐다(덮어쓰기, 몇 개 사라지는지 먼저 보여 줌).
function DayCopySheet({
  from,
  fixed,
  basic,
  onClose,
  onApply,
}: {
  from: number;
  fixed: BlockInput[];
  basic: BlockInput[];
  onClose: () => void;
  onApply: (next: BlockInput[]) => void;
}) {
  const [to, setTo] = useState<number[]>([]);
  const src = fixed.filter((b) => b.weekday === from && mine(b));
  const next = copyDay(fixed, from, to);
  const pair = to.length ? firstOverlap([...basic, ...next]) : null;
  const lost = lostBy(fixed, from, to);
  const targets = to.filter((d) => d !== from);
  const problem =
    src.length === 0
      ? `${DAY_NAMES[from]}요일 일정 없음`
      : pair
        ? `겹침: ${blockText(pair[0])} · ${blockText(pair[1])}`
        : null;
  const toggle = (d: number) => setTo((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d].sort()));
  const preset = presetOf([...new Set([...to, from])].sort());
  return (
    <Sheet
      open
      onClose={onClose}
      title={`${DAY_NAMES[from]}요일 복사`}
      action={{ label: '복사', onPress: () => onApply(next), disabled: !!problem || targets.length === 0 }}
      footer={
        problem || lost > 0 ? (
          <View accessibilityLiveRegion="polite" aria-live="polite">
            {problem ? <Warn>{problem}</Warn> : null}
            {!problem && lost > 0 ? (
              <Text kind="xs" color="inkSub">
                {`있던 일정 ${lost}개 덮어씀`}
              </Text>
            ) : null}
          </View>
        ) : undefined
      }
    >
      <View style={styles.field}>
        <Text kind="strong">어느 요일에</Text>
        <View style={styles.presets}>
          {DAY_PRESETS.filter((p) => p.key !== 'daily').map((p) => (
            <Chip
              key={p.key}
              label={p.label}
              on={preset === p.key}
              onPress={() => setTo(p.days.filter((d) => d !== from))}
            />
          ))}
          <Chip label="나머지 전부" on={to.length === 6} onPress={() => setTo(ALL_DAYS.filter((d) => d !== from))} />
        </View>
        <View style={styles.days}>
          {ALL_DAYS.map((d) =>
            d === from ? (
              <Chip key={d} label={DAY_NAMES[d]} on fixed style={styles.day} />
            ) : (
              <Chip key={d} label={DAY_NAMES[d]} on={to.includes(d)} onPress={() => toggle(d)} style={styles.day} />
            ),
          )}
        </View>
      </View>
    </Sheet>
  );
}

// 잠·식사 시각 + 식사를 틈으로 칠지. 7일 모두 같은 값(요일마다 다른 건 그리드에 고정 일정으로).
function BasicSheet({
  value,
  mealsAsGap,
  fixed,
  onClose,
  onApply,
}: {
  value: BasicLife;
  mealsAsGap: boolean;
  fixed: BlockInput[];
  onClose: () => void;
  onApply: (b: BasicLife, mealsAsGap: boolean) => void;
}) {
  const [b, setB] = useState(value);
  const [gap, setGap] = useState(mealsAsGap);
  // 끼니 줄은 늘 세 개. 안 먹는 끼는 b.meals 에서 빠지고, 다시 켜면 기본 시각으로(이슈 '시간표 다듬기')
  const [open, setOpen] = useState<string | null>(null);
  const pair = basicProblem(b) ? null : firstOverlap([...basicBlocks(b), ...fixed]);
  const problem = basicProblem(b) ?? (pair ? `겹침: ${blockText(pair[0])} · ${blockText(pair[1])}` : null);
  const setMeal = (label: string, patch: Partial<Meal>) =>
    setB((p) => ({ ...p, meals: p.meals.map((m) => (m.label === label ? { ...m, ...patch } : m)) }));
  const toggleMeal = (d: Meal) =>
    setB((p) => {
      const off = !p.meals.some((m) => m.label === d.label);
      const order = (m: Meal) => DEFAULT_BASIC.meals.findIndex((x) => x.label === m.label);
      const meals = off
        ? [...p.meals, d].sort((x, y) => order(x) - order(y))
        : p.meals.filter((m) => m.label !== d.label);
      return { ...p, meals };
    });
  const setRest = (patch: Partial<Rest>) => setB((p) => ({ ...p, rest: { ...p.rest, ...patch } }));
  const flip = (key: string) => setOpen((k) => (k === key ? null : key));
  return (
    <Sheet
      open
      onClose={onClose}
      title="기본 생활"
      action={{ label: '적용', onPress: () => onApply(b, gap), disabled: !!problem }}
      footer={
        problem ? (
          <View accessibilityLiveRegion="polite" aria-live="polite">
            <Warn>{problem}</Warn>
          </View>
        ) : undefined
      }
    >
      {/* 시각 버튼 8줄이 한꺼번에 보여 길고 복잡했다 → 한 줄씩, 누른 줄만 펼침 */}
      <View>
        <LifeRow
          label="잠"
          value={`${clock(b.sleepStart)}–${clock(b.wake)}`}
          open={open === '잠'}
          onPress={() => flip('잠')}
        >
          <TimeStepper
            label="잠드는 시각"
            value={b.sleepStart}
            onChange={(v) => setB((p) => ({ ...p, sleepStart: v }))}
          />
          <TimeStepper label="일어나는 시각" value={b.wake} onChange={(v) => setB((p) => ({ ...p, wake: v }))} />
        </LifeRow>
        <LifeRow label={PREP_LABEL} value={`일어나고 ${PREP_MIN}분`} />
        <LifeRow
          label={REST_LABEL}
          value={restText(b.rest)}
          dim={b.rest.evening.every((r) => r === null)}
          open={open === REST_LABEL}
          onPress={() => flip(REST_LABEL)}
        >
          <Text kind="xs" color="inkSub">
            잠들 때까지 틈에서 빼요
          </Text>
          {/* 시작을 바꾸면 고른 요일 전부가 그 시각. 요일마다 다르면(예전 '일 18:00') 글자로 보여 주고 그대로 둔다 */}
          <TimeStepper
            label="시작"
            value={mainEvening(b.rest)}
            onChange={(v) => setRest({ evening: b.rest.evening.map((r) => (r === null ? null : v)) })}
          />
          <DayChips
            days={ALL_DAYS.filter((d) => b.rest.evening[d] !== null)}
            onChange={(days) =>
              setRest({
                evening: ALL_DAYS.map((d) => (days.includes(d) ? (b.rest.evening[d] ?? mainEvening(b.rest)) : null)),
              })
            }
          />
        </LifeRow>
        <LifeRow
          label={OFF_LABEL}
          value={offText(b.rest)}
          dim={b.rest.offDays.length === 0}
          open={open === OFF_LABEL}
          onPress={() => flip(OFF_LABEL)}
        >
          <Text kind="xs" color="inkSub">
            고른 날의 이 시간은 틈에서 빼요
          </Text>
          <DayChips days={b.rest.offDays} onChange={(d) => setRest({ offDays: d })} />
          {b.rest.offDays.length ? (
            <>
              <TimeStepper label="시작" value={b.rest.offStart} onChange={(v) => setRest({ offStart: v })} />
              <TimeStepper label="끝" value={b.rest.offEnd} onChange={(v) => setRest({ offEnd: v })} />
            </>
          ) : null}
        </LifeRow>
        {DEFAULT_BASIC.meals.map((d) => {
          const m = b.meals.find((x) => x.label === d.label);
          return (
            <LifeRow
              key={d.label}
              label={d.label}
              value={m ? `${clock(m.start)}–${clock(m.end)}` : '안 먹음'}
              dim={!m}
              open={open === d.label}
              onPress={() => flip(d.label)}
            >
              {m ? (
                <>
                  <TimeStepper label="시작" value={m.start} onChange={(v) => setMeal(d.label, { start: v })} />
                  <TimeStepper label="끝" value={m.end} onChange={(v) => setMeal(d.label, { end: v })} />
                </>
              ) : null}
              <Chip label={`${d.label}은 안 먹음`} on={!m} onPress={() => toggleMeal(m ?? d)} />
            </LifeRow>
          );
        })}
      </View>
      {/* 칩 줄에 있을 땐 뜻이 안 통해서(10-21 실폰) 식사 칸 아래로. 기본은 꺼짐 = 식사는 틈에서 뺌 */}
      <View style={styles.field}>
        <Chip label="식사 시간도 틈에 넣기" on={gap} onPress={() => setGap((v) => !v)} />
        <Text kind="xs" color="inkSub">
          밥 먹으며 책 · 강의를 볼 때
        </Text>
      </View>
    </Sheet>
  );
}

// 요일 칩 7개(월~일) — 여러 개 고름
function DayChips({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  return (
    <View style={styles.days}>
      {ALL_DAYS.map((d) => (
        <Chip
          key={d}
          label={DAY_NAMES[d]}
          on={days.includes(d)}
          accessibilityLabel={`${DAY_NAMES[d]}요일`}
          style={styles.day}
          onPress={() => onChange(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b))}
        />
      ))}
    </View>
  );
}

// "매일" · "월–금" · "월 수 금" — 요일 묶음 글자
function daysText(days: number[]): string {
  if (days.length === 7) return '매일';
  if (days.join() === '0,1,2,3,4') return '월–금';
  if (days.join() === '5,6') return '토·일';
  return days.map((d) => DAY_NAMES[d]).join(' ');
}

// 저녁 쉬기에서 가장 많은 요일이 쓰는 시각(없으면 기본 22:00)
function mainEvening(r: Rest): number {
  const count = new Map<number, number>();
  for (const v of r.evening) if (v !== null) count.set(v, (count.get(v) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? DEFAULT_BASIC.rest.evening[0]!;
}

// "매일 22:00부터" · "월–금 22:00 · 일 18:00부터" / "안 둬요"
function restText(r: Rest): string {
  const byTime = new Map<number, number[]>();
  r.evening.forEach((v, d) => {
    if (v !== null) byTime.set(v, [...(byTime.get(v) ?? []), d]);
  });
  const parts = [...byTime.entries()]
    .sort((a, b) => a[1][0]! - b[1][0]!)
    .map(([v, days]) => `${daysText(days)} ${clock(v)}`);
  return parts.length ? `${parts.join(' · ')}부터` : '안 둬요';
}

// "토·일 13:00–18:00" / "없어요"
function offText(r: Rest): string {
  return r.offDays.length ? `${daysText(r.offDays)} ${clock(r.offStart)}–${clock(r.offEnd)}` : '없음';
}

// 기본 생활 시트의 한 줄. onPress 가 없으면 고칠 수 없는 줄(준비).
function LifeRow({
  label,
  value,
  dim,
  open,
  onPress,
  children,
}: {
  label: string;
  value: string;
  dim?: boolean;
  open?: boolean;
  onPress?: () => void;
  children?: ReactNode;
}) {
  const c = usePalette();
  return (
    <View style={[styles.lifeRow, { borderColor: c.line }]}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityState={onPress ? { expanded: !!open } : undefined}
        accessibilityLabel={`${label} ${value}${onPress ? ', 고치기' : ''}`}
        style={[styles.rowBtn, styles.lifeBtn]}
      >
        <Text kind="strong" style={styles.lifeLabel}>
          {label}
        </Text>
        <Text kind="sub" num color={dim ? 'inkSub' : 'ink'} style={styles.grow}>
          {value}
        </Text>
        {onPress ? (
          <Text kind="sub" color="accent" style={styles.strong}>
            {open ? '닫기' : '고치기'}
          </Text>
        ) : null}
      </Pressable>
      {open ? <View style={styles.lifeBody}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl },
  top: { paddingHorizontal: space.l, paddingTop: space.m, gap: space.xs },
  basicRow: { flex: 1, borderRadius: radius.m, paddingHorizontal: space.m, minHeight: 40 },
  pick: { borderRadius: radius.m, paddingHorizontal: space.m, gap: space.xs, maxWidth: 180, minHeight: 36 },
  pickName: { flexShrink: 1 },
  barRow: { flexDirection: 'row', gap: space.s },
  addBtn: { flexGrow: 0, paddingHorizontal: space.m },
  hint: { paddingHorizontal: space.l, marginTop: space.xs },
  grid: { flex: 1, marginTop: space.s, marginHorizontal: space.s, borderRadius: radius.l, overflow: 'hidden' },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }, // 요일 7개가 320~390 폭에서 넘치지 않게 줄바꿈(#97)
  // 7칸이 320 폭에서도 한 줄에 (칸 높이 44는 유지)
  day: { flex: 1, paddingHorizontal: 0, alignItems: 'center' },
  rowBtn: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 44 },
  grow: { flex: 1 },
  strong: { fontWeight: '700' },
  field: { gap: space.s },
  fieldHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.s },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  recent: { gap: space.xs },
  nameInput: { fontSize: 20, fontWeight: '700', minHeight: 48, borderBottomWidth: 1, paddingVertical: space.s },
  dayRow: { flexDirection: 'row', gap: 6 },
  moveRow: { flexDirection: 'row' },
  dayCircle: { flex: 1, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dimDay: { opacity: 0.6 },
  center: { alignSelf: 'center' },
  actions: { paddingHorizontal: space.l, paddingTop: space.s, paddingBottom: space.m, gap: space.xs },
  footer: { gap: space.s },
  lifeRow: { borderBottomWidth: StyleSheet.hairlineWidth },
  lifeLabel: { width: 44 },
  lifeBtn: { paddingRight: space.s }, // 웹 시트 스크롤 막대가 '고치기'를 덮던 것(320 ego-lite)
  lifeBody: { gap: space.m, paddingBottom: space.l },
});
