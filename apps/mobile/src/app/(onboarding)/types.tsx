// 2 나는? — PATCH /me { types, customType } (화면별데이터 2번). 처음 한 번 + 설정에서 수정(#23).
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Chip, Loading, Text, Warn } from '@/components/ui';
import { ApiError, type Me, patchMe } from '@/lib/api';
import { useSession } from '@/lib/session';
import { radius, space, text } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';
import { PREVIEW_NOTE, USER_TYPE_OPTIONS, type UserType } from '@/lib/user-types';

// 세션(/me)을 기다린 뒤 폼을 띄운다 — 새로고침으로 바로 열면 me 가 늦게 와서 빈 값으로 시작하고, 그대로 저장하면 유형이 지워진다(리뷰 10-24)
export default function TypesScreen() {
  const c = usePalette();
  const { status, me } = useSession();
  if (status === 'out') return <Redirect href="/" />;
  if (!me) {
    return (
      <SafeAreaView style={[styles.screen, styles.scroll, { backgroundColor: c.bg }]}>
        <Loading />
      </SafeAreaView>
    );
  }
  return <TypesForm me={me} />;
}

function TypesForm({ me }: { me: Me }) {
  const c = usePalette();
  const { refresh } = useSession();
  // 설정(18번)에서 열면 고른 적이 있다(types 가 배열) → 지금 값을 미리 채우고, 저장 뒤 설정으로 돌아간다
  const editing = me.types !== null;
  const [picked, setPicked] = useState<UserType[]>(() => (me.types ?? []) as UserType[]);
  const [customName, setCustomName] = useState(me.customType ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (key: UserType) =>
    setPicked((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));

  const chosen = USER_TYPE_OPTIONS.filter((o) => picked.includes(o.key) && o.key !== 'custom');
  const chips = [...new Set(chosen.flatMap((o) => o.timetableChips.map((t) => t.label)))];
  const challenges = [...new Set(chosen.flatMap((o) => o.challenges))].slice(0, 3);
  // '직접'을 골랐는데 이름이 비면 서버가 조용히 null 로 저장한다 → 다음을 막고 이유를 보여준다
  const needsName = picked.includes('custom') && customName.trim() === '';
  const notes = picked.map((k) => PREVIEW_NOTE[k]).filter((n): n is string => !!n);

  // 건너뛰기 = 빈 배열 저장(고른 적 있음). 1번으로 돌아가면 시간표가 없을 때 3번으로 보낸다(index.tsx).
  const save = async (types: UserType[]) => {
    setBusy(true);
    setError(null);
    try {
      await patchMe({ types, customType: types.includes('custom') ? customName : null });
      await refresh(); // 세션의 me.types 를 갱신해야 1번이 다시 여기로 보내지 않는다
      if (editing && router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '저장하지 못했어요. 다시 시도해 주세요');
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text kind="hero">나는?</Text>
        <Text color="inkSub">
          {editing
            ? '유형은 시간표 칩과 추천에만 쓰여요. 바꿔도 시간표와 챌린지는 그대로예요.'
            : '여러 개 골라도 돼요. 고른 대로 시간표 칩과 추천이 달라져요.'}
        </Text>

        <View style={styles.chips}>
          {USER_TYPE_OPTIONS.map((o) => (
            <Chip key={o.key} label={o.label} on={picked.includes(o.key)} onPress={() => toggle(o.key)} />
          ))}
        </View>

        {picked.includes('custom') ? (
          <View style={styles.field}>
            <Text kind="sub" color="inkSub" nativeID="custom-type-label">
              직접 적는 유형
            </Text>
            <TextInput
              value={customName}
              onChangeText={setCustomName}
              placeholder="예: 혼자 사는 사람…"
              placeholderTextColor={c.inkSub}
              maxLength={20}
              autoComplete="off"
              autoCorrect={false}
              returnKeyType="done"
              accessibilityLabelledBy="custom-type-label"
              style={[
                styles.input,
                text.body,
                styles.inputSize,
                { color: c.ink, backgroundColor: c.surface, borderColor: c.track },
              ]}
            />
            {needsName ? (
              <Text kind="xs" color="inkSub">
                {'이름을 적거나 "+ 직접"을 빼면 다음으로 갈 수 있어요'}
              </Text>
            ) : null}
          </View>
        ) : null}

        {chosen.length > 0 ? (
          <Card>
            <Text kind="xs" color="inkSub">
              시간표 칩
            </Text>
            <Text>{chips.join(' · ')}</Text>
            <Text kind="xs" color="inkSub" style={styles.gapTop}>
              추천 챌린지
            </Text>
            <Text>{challenges.join(', ')}</Text>
            {notes.map((n) => (
              <Text key={n} kind="sub" color="inkSub" style={styles.gapTop}>
                {n}
              </Text>
            ))}
          </Card>
        ) : null}

        <View accessibilityLiveRegion="polite" aria-live="polite">
          {error ? <Warn>{error}</Warn> : null}
        </View>
      </ScrollView>

      <View style={styles.actions}>
        {/* 취소는 절대 저장하지 않는다(뒤가 없으면 1번으로). 건너뛰기 = 빈 배열 저장 */}
        <Button
          kind="text"
          onPress={() => (editing ? (router.canGoBack() ? router.back() : router.replace('/')) : void save([]))}
          disabled={busy}
        >
          {editing ? '취소' : '건너뛰기'}
        </Button>
        <Button
          onPress={() => void save(picked)}
          disabled={picked.length === 0 || needsName}
          busy={busy}
          style={styles.next}
        >
          {editing ? '저장' : '다음'}
        </Button>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { paddingHorizontal: space.xl - 4, paddingTop: space.xl, paddingBottom: space.xxl, gap: space.m },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, marginTop: space.s },
  field: { gap: space.xs },
  // 16 미만이면 iOS 웹에서 입력칸 누를 때 화면이 확대된다 (mobile-native)
  inputSize: { fontSize: 16 },
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    minHeight: 48,
  },
  gapTop: { marginTop: space.s },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.l, paddingBottom: space.xl },
  next: { flex: 1, alignSelf: 'auto' },
});
