// 2 생활 유형 — PATCH /me { types, customType } (화면별데이터 2번). 처음 한 번 + 설정에서 수정(#23).
// (#165 첫인상) 제목 '나는?' → '생활 유형' + 왜 묻는지 한 줄, 미리보기 자리를 처음부터(점선), 처음 설정이면 위에 두 칸 진행 막대(유형 → 시간표).
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Chip, Loading, ScreenHeader, Text, Warn } from '@/components/ui';
import { CustomTypeInput } from '@/components/custom-type';
import { SetupSteps } from '@/components/setup-steps';
import { ApiError, type Me, patchMe } from '@/lib/api';
import { useSession } from '@/lib/session';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';
import { PREVIEW_NOTE, USER_TYPE_OPTIONS, type UserType } from '@/lib/user-types';

// 세션(/me)을 기다린 뒤 폼을 띄운다 — 새로고침으로 바로 열면 me 가 늦게 와서 빈 값으로 시작하고, 그대로 저장하면 유형이 지워진다(리뷰 10-24)
export default function TypesScreen() {
  const c = usePalette();
  const { me } = useSession();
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
  const { refresh, hasTimetable } = useSession();
  // 설정(18번)에서 열면 고른 적이 있다(types 가 배열) → 지금 값을 미리 채우고, 저장 뒤 설정으로 돌아간다
  const editing = me.types !== null;
  const [picked, setPicked] = useState<UserType[]>(() => (me.types ?? []) as UserType[]);
  const [custom, setCustom] = useState(me.customType ?? '');
  const hasCustom = picked.includes('custom');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (key: UserType) =>
    setPicked((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));

  const chosen = USER_TYPE_OPTIONS.filter((o) => picked.includes(o.key));
  const challenges = [...new Set(chosen.flatMap((o) => o.challenges))].slice(0, 3);
  const notes = picked.map((k) => PREVIEW_NOTE[k]).filter((n): n is string => !!n);

  // 건너뛰기 = 빈 배열 저장(고른 적 있음). 1번으로 돌아가면 시간표가 없을 때 3번으로 보낸다(index.tsx).
  const save = async (types: UserType[]) => {
    setBusy(true);
    setError(null);
    try {
      await patchMe({ types, customType: types.includes('custom') ? custom.trim() : null });
      await refresh(); // 세션의 me.types 를 갱신해야 1번이 다시 여기로 보내지 않는다
      if (editing && router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '저장 실패');
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {!editing ? <SetupSteps step={0} /> : null}
        <ScreenHeader title="생활 유형" sub={editing ? undefined : '여러 개 선택 가능'} />

        <View style={styles.chips}>
          {USER_TYPE_OPTIONS.map((o) => (
            <Chip key={o.key} label={o.label} on={picked.includes(o.key)} onPress={() => toggle(o.key)} />
          ))}
          <Chip label="직접 입력" on={hasCustom} onPress={() => toggle('custom')} />
        </View>
        {hasCustom ? <CustomTypeInput value={custom} onChange={setCustom} /> : null}

        {/* 미리보기 — 고르기 전에도 자리를 점선으로(빈 화면 대신 '고르면 여기 뭐가 나오는지') */}
        {chosen.length > 0 ? (
          <View style={[styles.prev, { backgroundColor: c.surface }]}>
            <Text kind="xs" color="inkSub">
              추천 챌린지
            </Text>
            <View style={styles.pills}>
              {challenges.map((x) => (
                <View key={x} style={[styles.pill, { backgroundColor: c.soft }]}>
                  <Text kind="sub" color="teum" style={styles.bold}>
                    {x}
                  </Text>
                </View>
              ))}
            </View>
            {notes.map((n) => (
              <Text key={n} kind="xs" color="inkSub" style={styles.gapTop}>
                {n}
              </Text>
            ))}
          </View>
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
          disabled={picked.length === 0 || (hasCustom && !custom.trim())}
          busy={busy}
          style={styles.next}
        >
          {editing ? '저장' : hasTimetable ? '다음' : '다음'}
        </Button>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.xl, gap: space.l },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  gapTop: { marginTop: space.xs },
  prev: { borderRadius: radius.l, padding: space.l, gap: space.s },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { borderRadius: radius.m, paddingHorizontal: 10, paddingVertical: 4 },
  bold: { fontWeight: '600' },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingTop: space.s,
    paddingBottom: space.l,
  },
  next: { flex: 1, alignSelf: 'auto' },
});
