import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Chip, Loading, Pressable, Section, Text, Toast, Warn } from '@/components/ui';
import { ApiError, createInquiry, getInquiries, type Inquiry } from '@/lib/api';
import { BODY_MAX, KINDS, agoKo, kindLabel, statusKo, type InquiryKind } from '@/lib/inquiries';
import { radius, space } from '@/lib/theme';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { usePaged } from '@/lib/use-paged';
import { usePalette } from '@/lib/use-palette';

// 25 문의하기(설정 › 더). 종류 3개 + 글. 기기·브라우저는 헤더로 같이 간다(기록 내용은 안 감).
// 오프라인이면 폰에 쌓아두지 않고 "연결되면 보낼 수 있어요" — 쓴 글은 그대로 둔다.
export default function InquiryScreen() {
  const c = usePalette();
  const list = usePaged<Inquiry>((cursor, signal) => getInquiries(cursor, signal));
  const [kind, setKind] = useState<InquiryKind | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null); // 펼친 문의

  const ready = !!kind && body.trim().length > 0 && body.trim().length <= BODY_MAX;
  const send = async (): Promise<boolean> => {
    if (!ready || busy || !kind) return false;
    setBusy(true);
    setErr(null);
    try {
      const sent = await createInquiry({ kind, body: body.trim() });
      list.prepend(sent);
      setKind(null);
      setBody('');
      setToast('받았어요');
      return true;
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '연결되면 보낼 수 있어요');
      return false;
    } finally {
      setBusy(false);
    }
  };
  // 쓰던 글이 있으면 나갈 때 묻는다(#145)
  const guard = useLeaveGuard({
    dirty: body.trim().length > 0,
    onSave: send,
    saveLabel: '보내고 나가기',
    canSave: ready,
    title: '쓰던 문의를 보낼까요?',
    dropLabel: '안 보내고 나가기',
  });

  if (list.error instanceof ApiError && list.error.status === 401) return <Redirect href="/" />;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <View>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
            accessibilityRole="button"
            accessibilityLabel="설정으로"
            hitSlop={12}
            style={styles.back}
          >
            <Text kind="sub" color="accent">‹ 뒤로</Text>
          </Pressable>
          <Text kind="title">문의하기</Text>
          <Text kind="sub" color="inkSub">
            막히는 거나 바라는 거 편하게 적어 주세요
          </Text>
        </View>

        <Section title="어떤 일인가요">
          <View style={styles.chips} accessibilityRole="radiogroup">
            {KINDS.map((k) => (
              <Chip key={k.key} label={k.label} on={kind === k.key} onPress={() => setKind(k.key)} />
            ))}
          </View>
        </Section>

        <Section title="내용">
          <View style={styles.form}>
            <TextInput
              value={body}
              onChangeText={setBody}
              placeholder="어떤 화면에서 무엇을 했더니 어떻게 됐는지"
              placeholderTextColor={c.inkSub}
              multiline
              maxLength={BODY_MAX}
              accessibilityLabel="문의 내용"
              style={[styles.input, { color: c.ink, backgroundColor: c.surface }]}
            />
            <View style={styles.meta}>
              <Text kind="xs" color="inkSub" style={styles.grow}>
                앱 버전과 기기만 같이 가요
              </Text>
              <Text kind="xs" color="inkSub" num>
                {body.length} / {BODY_MAX}
              </Text>
            </View>
            <View accessibilityLiveRegion="polite" aria-live="polite">
              {err ? <Warn>{err}</Warn> : null}
            </View>
            <Button onPress={() => void send()} disabled={!ready || busy} busy={busy}>
              보내기
            </Button>
          </View>
        </Section>

        <Section title="내 문의">
          {!list.items ? (
            <Loading error={list.error} onRetry={list.reload} />
          ) : list.items.length === 0 ? (
            <Text kind="sub" color="inkSub" style={styles.empty}>
              아직 보낸 문의가 없어요
            </Text>
          ) : (
            list.items.map((i, idx) => {
              const expanded = open === i.id;
              const done = !!i.answer;
              return (
                <Pressable
                  key={i.id}
                  onPress={() => setOpen(expanded ? null : i.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  accessibilityLabel={`${kindLabel(i.kind)} 문의, ${statusKo(i)}`}
                  style={[styles.item, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
                >
                  <View style={styles.itemTop}>
                    <Text kind="strong" numberOfLines={expanded ? undefined : 1} style={styles.grow}>
                      {i.body}
                    </Text>
                    <Text kind="sub" color={done ? 'ink' : 'inkSub'}>
                      {statusKo(i)}
                      {done ? (expanded ? ' ⌃' : ' ›') : ''}
                    </Text>
                  </View>
                  <Text kind="xs" color="inkSub">
                    {kindLabel(i.kind)} · {agoKo(i.createdAt)}
                  </Text>
                  {expanded && i.answer ? (
                    <View style={[styles.answer, { backgroundColor: c.surface }]}>
                      <Text kind="xs" color="inkSub">
                        답변{i.answeredAt ? ` · ${agoKo(i.answeredAt)}` : ''}
                      </Text>
                      <Text kind="sub">{i.answer}</Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })
          )}
          {list.items && list.error ? <Warn>{list.error.message}</Warn> : null}
          {list.items && list.hasMore ? (
            <Button kind="secondary" onPress={list.more} busy={list.busy} disabled={list.busy}>
              더 보기
            </Button>
          ) : null}
        </Section>
      </ScrollView>
      <Toast message={toast} onDismiss={() => setToast(null)} />
      {guard.dialog}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.xl, gap: space.xl, maxWidth: 640, width: '100%', alignSelf: 'center' },
  back: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, paddingTop: space.xs },
  form: { gap: space.s, paddingTop: space.xs },
  input: {
    borderRadius: radius.l,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    minHeight: 112,
    fontSize: 16, // 16 아래면 iOS 사파리가 확대
    textAlignVertical: 'top',
  },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  empty: { paddingVertical: space.s },
  item: { paddingVertical: space.m, gap: 2, minHeight: 46 },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  grow: { flex: 1 },
  answer: { borderRadius: radius.m, padding: space.m, gap: space.xs, marginTop: space.s },
});
