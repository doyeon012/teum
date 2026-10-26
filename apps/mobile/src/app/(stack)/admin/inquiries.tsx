import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Chip, Empty, Loading, Pressable, Text, Warn } from '@/components/ui';
import { ApiError, getAdminInquiries, updateInquiry, type AdminInquiry } from '@/lib/api';
import { BODY_MAX, agoKo, deviceKo, githubIssueUrl, kindLabel, type InquiryStatus } from '@/lib/inquiries';
import { useSession } from '@/lib/session';
import { radius, space } from '@/lib/theme';
import { usePaged } from '@/lib/use-paged';
import { usePalette } from '@/lib/use-palette';

const TABS: { key: InquiryStatus; label: string }[] = [
  { key: 'open', label: '답 안 함' },
  { key: 'answered', label: '답함' },
  { key: 'closed', label: '닫음' },
];

// 27 관리자 · 문의 답변. 설정 '더 > 관리자' 에서. 답변 보내기 → 사용자 25번에 '답변 왔어요'. 닫기는 답 없이 끝낼 때.
// 답변·닫기는 서버가 admin_actions 에 전·후를 남긴다. 기록 열어보기는 없음(10-19 삭제, 필요하면 DB 직접).
export default function AdminInquiriesScreen() {
  const c = usePalette();
  const { me } = useSession();
  const [tab, setTab] = useState<InquiryStatus>('open');
  const list = usePaged<AdminInquiry>((cursor, signal) => getAdminInquiries(tab, cursor, signal), [tab]);

  if (me && me.role !== 'admin') return <Redirect href="/settings" />;
  if (list.error instanceof ApiError && list.error.status === 404) return <Redirect href="/settings" />;
  if (list.error instanceof ApiError && list.error.status === 401) return <Redirect href="/" />;

  // 상태가 바뀐 줄은 지금 탭에서 빠진다(답함 탭에서 답을 고치면 그대로 남음)
  const changed = (next: AdminInquiry) => list.replace((it) => (it.id !== next.id ? it : next.status === tab ? next : null));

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
          <Text kind="title">문의 답변</Text>
          <Text kind="sub" color="inkSub">
            답을 보내면 그 사람 문의 목록에 &lsquo;답변 왔어요&rsquo;로 보여요. 알림은 안 가요.
          </Text>
        </View>

        <View style={styles.chips} accessibilityRole="radiogroup">
          {TABS.map((t) => (
            <Chip key={t.key} label={t.label} on={tab === t.key} onPress={() => setTab(t.key)} />
          ))}
        </View>

        {!list.items ? (
          <Loading error={list.error} onRetry={list.reload} />
        ) : list.items.length === 0 ? (
          <Empty title={tab === 'open' ? '답할 문의가 없어요' : '아직 없어요'} />
        ) : (
          list.items.map((i) => <InquiryCard key={i.id} i={i} onChanged={changed} />)
        )}
        {list.items && list.error ? <Warn>{list.error.message}</Warn> : null}
        {list.items && list.hasMore ? (
          <Button kind="secondary" onPress={list.more} busy={list.busy} disabled={list.busy}>
            더 보기
          </Button>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function InquiryCard({ i, onChanged }: { i: AdminInquiry; onChanged: (next: AdminInquiry) => void }) {
  const c = usePalette();
  const [draft, setDraft] = useState(i.answer ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const text = draft.trim();
  const canSend = text.length > 0 && text !== (i.answer ?? '');

  const run = async (body: { answer: string } | { close: true }) => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      onChanged(await updateInquiry(i.id, body));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '보내지 못했어요');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <View style={styles.top}>
        <Text kind="strong">{kindLabel(i.kind)}</Text>
        <Text kind="xs" color="inkSub" style={styles.grow} numberOfLines={1}>
          {i.nickname} · {agoKo(i.createdAt)}
        </Text>
      </View>
      <Text>{i.body}</Text>
      <Text kind="xs" color="inkSub">
        {deviceKo(i.client, i.userAgent)}
      </Text>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        placeholder="답변"
        placeholderTextColor={c.inkSub}
        multiline
        maxLength={BODY_MAX}
        accessibilityLabel="답변"
        style={[styles.input, { borderColor: c.line, color: c.ink, backgroundColor: c.bg }]}
      />
      <View accessibilityLiveRegion="polite" aria-live="polite">
        {err ? <Warn>{err}</Warn> : null}
      </View>
      <View style={styles.actions}>
        {i.status !== 'closed' ? (
          <Button kind="text" onPress={() => void run({ close: true })} disabled={busy}>
            닫기
          </Button>
        ) : null}
        <Button onPress={() => void run({ answer: text })} disabled={!canSend || busy} busy={busy} style={styles.grow}>
          {i.answer ? '답변 고쳐 보내기' : '답변 보내기'}
        </Button>
      </View>
      {i.kind === 'bug' ? (
        <Button kind="text" onPress={() => void Linking.openURL(githubIssueUrl(i))}>
          GitHub 이슈로 옮기기 ↗
        </Button>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingVertical: space.xl, gap: space.m, maxWidth: 720, width: '100%', alignSelf: 'center' },
  head: { gap: space.xs },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', gap: space.s },
  top: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  grow: { flex: 1 },
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: space.m,
    minHeight: 88,
    fontSize: 16, // 16 아래면 iOS 사파리가 확대
    textAlignVertical: 'top',
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.s },
});
