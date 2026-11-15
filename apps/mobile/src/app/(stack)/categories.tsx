import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Loading, Pressable, ScreenHeader, Text } from '@/components/ui';
import { ApiError, createCategory, getCategories, patchCategory, type TopCategory } from '@/lib/api';
import { EASE_OUT_CSS } from '@/lib/motion';
import { radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { usePalette } from '@/lib/use-palette';

// 18 설정 › 카테고리. 대분류 11개는 숨기기만, 소분류는 추가·이름 바꾸기·숨기기. 지우지 않는다(지난 회고 합계 보호).
// 한 번에 하나만 편집(펼친 대분류 하나, 열린 입력 하나). 저장은 바로 서버 — 실패하면 그 줄 아래 한 줄.
export default function CategoriesScreen() {
  const c = usePalette();
  const [showHidden, setShowHidden] = useState(false);
  const list = useApi((signal) => getCategories(showHidden, signal), [showHidden]);
  const [open, setOpen] = useState<string | null>(null); // 펼친 대분류
  // id null = 새 소분류. orig = 연 때 이름 — 다르면 고치는 중(#158 나가기 확인)
  const [editing, setEditing] = useState<{ parentId: string; id: string | null; name: string; orig: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async (): Promise<boolean> => {
    if (!editing || busy) return false;
    const name = editing.name.trim();
    if (!name) {
      setEditing(null);
      return true;
    }
    setBusy(true);
    setErr(null);
    try {
      if (editing.id) await patchCategory(editing.id, { name });
      else await createCategory({ parentId: editing.parentId, name });
      setEditing(null);
      list.reload();
      return true;
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '저장하지 못했어요');
      return false;
    } finally {
      setBusy(false);
    }
  };
  // 이름을 쓰다 나가면 묻기(#158). 숨기기는 바로 저장이라 안 물음
  const guard = useLeaveGuard({
    dirty: editing !== null && editing.name.trim() !== editing.orig,
    onSave: save,
    canSave: !!editing?.name.trim(),
    title: '쓰던 이름을 저장할까요?',
  });

  if (list.error instanceof ApiError && list.error.status === 401) return <Redirect href="/" />; // 로그아웃 상태로 바로 열면(week 와 같은 규칙)
  if (!list.data) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Loading error={list.error} onRetry={list.reload} />
        </View>
      </SafeAreaView>
    );
  }

  const toggleHidden = async (id: string, hidden: boolean) => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    setEditing(null); // 고치던 줄이 숨겨져 사라질 수 있으니 편집은 접는다
    try {
      await patchCategory(id, { hidden });
      list.reload();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '저장하지 못했어요');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="카테고리" back={{ fallback: '/settings', label: '설정으로' }} />

        <Card style={styles.card}>
          {list.data.map((top, i) => (
            <TopRow
              key={top.id}
              top={top}
              first={i === 0}
              open={open === top.id}
              onToggle={() => {
                setOpen(open === top.id ? null : top.id);
                setEditing(null);
                setErr(null);
              }}
              editing={editing?.parentId === top.id ? editing : null}
              setEditing={(e) => {
                setEditing(e);
                setErr(null); // 편집을 바꾸거나 취소하면 지난 에러도 지움
              }}
              onSave={() => void save()}
              onHide={(id, hidden) => void toggleHidden(id, hidden)}
              busy={busy}
              err={open === top.id ? err : null}
            />
          ))}
        </Card>

        <Button kind="text" onPress={() => setShowHidden((v) => !v)}>
          {showHidden ? '숨긴 것 감추기' : '숨긴 것 보기'}
        </Button>
      </ScrollView>
      {guard.dialog}
    </SafeAreaView>
  );
}

type Editing = { parentId: string; id: string | null; name: string; orig: string };

function TopRow({
  top,
  first,
  open,
  onToggle,
  editing,
  setEditing,
  onSave,
  onHide,
  busy,
  err,
}: {
  top: TopCategory;
  first?: boolean;
  open: boolean;
  onToggle: () => void;
  editing: Editing | null;
  setEditing: (e: Editing | null) => void;
  onSave: () => void;
  onHide: (id: string, hidden: boolean) => void;
  busy: boolean;
  err: string | null; // 펼친 대분류 안, 입력 바로 아래에 보여 준다
}) {
  const c = usePalette();
  const count = top.children.length;
  // 깊이(11-13 #165 도연 '위에서부터 뿌려서 뎁스가 안 보여'): 대분류 = 카드 줄(이름 · 개수 · ›), 소분류 = 펼치면 안쪽 회색 상자.
  // 숨기기는 줄마다 두지 않고 펼친 상자 안으로 — 대분류 숨기기는 상자 맨 아래 한 줄.
  return (
    <View style={[styles.top, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${top.name}${top.hidden ? ' 숨김' : ''}, 소분류 ${count}개, ${open ? '접기' : '펼치기'}`}
        accessibilityState={{ expanded: open }}
        style={styles.row}
      >
        <Text kind="row" color={top.hidden ? 'inkSub' : 'ink'} numberOfLines={1} style={styles.grow}>
          {top.name}
        </Text>
        {top.hidden ? (
          <View style={[styles.tag, { backgroundColor: c.soft }]}>
            <Text kind="xs" color="inkSub">
              숨김
            </Text>
          </View>
        ) : null}
        {count ? (
          <Text kind="sub" color="inkSub" num>
            {count}
          </Text>
        ) : null}
        {/* 펼치면 › 가 160ms 동안 아래로 돈다(11-13) */}
        <Animated.View style={{
            transform: [{ rotate: open ? '90deg' : '0deg' }],
            transitionProperty: 'transform',
            transitionDuration: 160,
            transitionTimingFunction: EASE_OUT_CSS,
          }} aria-hidden>
          <Text kind="sub" color="inkSub" style={styles.chev}>
            ›
          </Text>
        </Animated.View>
      </Pressable>

      {open ? (
        <View style={[styles.children, { backgroundColor: c.bg }]}>
          {top.children.map((sub, i) =>
            editing?.id === sub.id ? (
              <NameInput
                key={sub.id}
                value={editing.name}
                onChange={(name) => setEditing({ ...editing, name })}
                onSave={onSave}
                onCancel={() => setEditing(null)}
                busy={busy}
              />
            ) : (
              <View
                key={sub.id}
                style={[styles.subRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
              >
                <View style={[styles.dot, { backgroundColor: sub.hidden ? c.track : c.inkSub }]} />
                <Pressable
                  onPress={() => setEditing({ parentId: top.id, id: sub.id, name: sub.name, orig: sub.name })}
                  accessibilityRole="button"
                  accessibilityLabel={`${sub.name} 이름 바꾸기`}
                  style={styles.grow}
                >
                  <Text kind="sub" color={sub.hidden ? 'inkSub' : 'ink'} numberOfLines={1}>
                    {sub.name}
                    {sub.hidden ? ' · 숨김' : ''}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => onHide(sub.id, !sub.hidden)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`${sub.name} ${sub.hidden ? '다시 보이기' : '숨기기'}`}
                  hitSlop={8}
                >
                  <Text kind="xs" color="inkSub">
                    {sub.hidden ? '보이기' : '숨기기'}
                  </Text>
                </Pressable>
              </View>
            ),
          )}
          {err ? (
            <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
              {err}
            </Text>
          ) : null}
          {editing && editing.id === null ? (
            <NameInput
              value={editing.name}
              onChange={(name) => setEditing({ ...editing, name })}
              onSave={onSave}
              onCancel={() => setEditing(null)}
              busy={busy}
            />
          ) : (
            <View
              style={[styles.subRow, count > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
            >
              <Pressable
                onPress={() => setEditing({ parentId: top.id, id: null, name: '', orig: '' })}
                accessibilityRole="button"
                accessibilityLabel={`${top.name}에 소분류 추가`}
                style={styles.grow}
              >
                <Text kind="sub" color="accent" style={styles.strong}>
                  + 소분류
                </Text>
              </Pressable>
              <Pressable
                onPress={() => onHide(top.id, !top.hidden)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`${top.name} ${top.hidden ? '다시 보이기' : '숨기기'}`}
                hitSlop={8}
              >
                <Text kind="xs" color="inkSub">
                  {top.hidden ? `${top.name} 보이기` : `${top.name} 숨기기`}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

function NameInput({
  value,
  onChange,
  onSave,
  onCancel,
  busy,
}: {
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
  onCancel: () => void;
  busy: boolean;
}) {
  const c = usePalette();
  // 입력은 한 줄 통째로, 저장·취소는 아래 줄(320px 에서 옆에 두면 취소가 잘림)
  return (
    <View style={styles.inputBlock}>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="예: IT 공부"
        placeholderTextColor={c.inkSub}
        maxLength={20}
        autoFocus
        autoComplete="off"
        autoCorrect={false}
        returnKeyType="done"
        onSubmitEditing={onSave}
        accessibilityLabel="소분류 이름"
        style={[styles.input, { color: c.ink, backgroundColor: c.soft }]}
      />
      <View style={styles.inputActions}>
        <Button kind="text" onPress={onCancel} disabled={busy}>
          취소
        </Button>
        <Button kind="secondary" onPress={onSave} busy={busy} disabled={busy || !value.trim()}>
          저장
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.xl, gap: space.xl },
  card: { gap: 0, paddingVertical: space.xs },
  top: { paddingVertical: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 50 },
  chev: { width: 16, textAlign: 'center', fontSize: 18 },
  tag: { borderRadius: 6, paddingHorizontal: 6 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 42 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  grow: { flex: 1 },
  strong: { fontWeight: '700' },
  children: { borderRadius: radius.m, paddingHorizontal: space.m, marginBottom: space.s, marginLeft: space.m },
  inputBlock: { gap: space.s, paddingVertical: space.s },
  inputActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.s },
  input: {
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    minHeight: 44,
  },
});
