import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Chip, Loading, Pressable, Text, Toast, Warn } from '@/components/ui';
import { ApiError, createInquiry, getInquiries, type Inquiry } from '@/lib/api';
import { BODY_MAX, KINDS, agoKo, kindLabel, statusKo, type InquiryKind } from '@/lib/inquiries';
import { radius, space } from '@/lib/theme';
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

  if (list.error instanceof ApiError && list.error.status === 401) return <Redirect href="/" />;

  const ready = !!kind && body.trim().length > 0 && body.trim().length <= BODY_MAX;
  const send = async () => {
    if (!ready || busy || !kind) return;
    setBusy(true);
    setErr(null);
    try {
      const sent = await createInquiry({ kind, body: body.trim() });
      list.prepend(sent);
      setKind(null);
      setBody('');
      setToast('받았어요');
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '연결되면 보낼 수 있어요');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <View style={styles.head}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
            accessibilityRole="button"
            accessibilityLabel="설정으로"
            hitSlop={12}
            style={styles.back}
          >
            <Text color="accent">‹ 설정</Text>
          </Pressable>
          <Text kind="title">문의하기</Text>
          <Text kind="sub" color="inkSub">
            막히거나 바라는 게 있으면 여기로. 읽고 답할게요.
          </Text>
        </View>

        <Card>
          <Text kind="xs" color="inkSub">
            어떤 일인가요
          </Text>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {KINDS.map((k) => (
              <Chip key={k.key} label={k.label} on={kind === k.key} onPress={() => setKind(k.key)} />
            ))}
          </View>
          <Text kind="xs" color="inkSub" style={styles.gapTop}>
            내용
          </Text>
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder="어떤 화면에서 무엇을 했더니 어떻게 됐는지 적어 주세요"
            placeholderTextColor={c.inkSub}
            multiline
            maxLength={BODY_MAX}
            accessibilityLabel="문의 내용"
            style={[styles.input, { borderColor: c.line, color: c.ink, backgroundColor: c.bg }]}
          />
          <Text kind="xs" color="inkSub" num style={styles.count}>
            {body.length} / {BODY_MAX}
          </Text>
          <Text kind="xs" color="inkSub">
            보내면 이 폰 정보(앱 버전·기기)가 같이 가요. 기록 내용은 안 가요.
          </Text>
          <View accessibilityLiveRegion="polite" aria-live="polite">
            {err ? <Warn>{err}</Warn> : null}
          </View>
          <Button onPress={() => void send()} disabled={!ready || busy} busy={busy}>
            보내기
          </Button>
        </Card>

        <Card>
          <Text kind="xs" color="inkSub">
            내 문의
          </Text>
          {!list.items ? (
            <Loading error={list.error} onRetry={list.reload} />
          ) : list.items.length === 0 ? (
            <Text kind="sub" color="inkSub">
              궁금한 게 생기면 여기로
            </Text>
          ) : (
            list.items.map((i) => {
              const expanded = open === i.id;
              const done = !!i.answer;
              return (
                <Pressable
                  key={i.id}
                  onPress={() => setOpen(expanded ? null : i.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  accessibilityLabel={`${kindLabel(i.kind)} 문의, ${statusKo(i)}`}
                  style={[styles.item, { borderTopColor: c.line }]}
                >
                  <View style={styles.itemTop}>
                    <Text kind="sub" numberOfLines={expanded ? undefined : 1} style={styles.grow}>
                      {i.body}
                    </Text>
                    <Text kind="xs" color={done ? 'accent' : 'inkSub'}>
                      {statusKo(i)}
                      {done ? (expanded ? ' ⌃' : ' ›') : ''}
                    </Text>
                  </View>
                  <Text kind="xs" color="inkSub">
                    {kindLabel(i.kind)} · {agoKo(i.createdAt)}
                  </Text>
                  {expanded && i.answer ? (
                    <View style={[styles.answer, { backgroundColor: c.soft }]}>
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
        </Card>
      </ScrollView>
      <Toast message={toast} onDismiss={() => setToast(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingVertical: space.xl, gap: space.m, maxWidth: 640, width: '100%', alignSelf: 'center' },
  head: { gap: space.xs },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  gapTop: { marginTop: space.s },
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: space.m,
    minHeight: 120,
    fontSize: 16, // 16 아래면 iOS 사파리가 확대
    textAlignVertical: 'top',
  },
  count: { textAlign: 'right' },
  item: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: space.m, gap: space.xs, minHeight: 44 },
  itemTop: { flexDirection: 'row', alignItems: 'flex-start', gap: space.m },
  grow: { flex: 1 },
  answer: { borderRadius: radius.m, padding: space.m, gap: space.xs, marginTop: space.xs },
});
