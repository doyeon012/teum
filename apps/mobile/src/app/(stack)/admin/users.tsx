import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdminHeader } from '@/components/admin-header';
import { Button, Card, Empty, Loading, Pressable, Section, Text, Warn } from '@/components/ui';
import {
  ApiError,
  getAdminCrons,
  getAdminUsers,
  patchAdminUser,
  withdrawAdminUser,
  type AdminUserRow,
  type AdminUsersPage,
} from '@/lib/api';
import { cronLine, lastSeenKo, mdKo } from '@/lib/admin';
import { useSession } from '@/lib/session';
import { radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePaged } from '@/lib/use-paged';
import { usePalette } from '@/lib/use-palette';

type Action = 'disable' | 'enable' | 'promote' | 'demote' | 'withdraw';
const ACTION: Record<
  Action,
  { label: string; confirm: string; body: { disabled?: boolean; role?: 'user' | 'admin' } }
> = {
  disable: { label: '로그인 막기', confirm: '즉시 로그아웃 · 다시 풀 수 있음', body: { disabled: true } },
  enable: { label: '막기 풀기', confirm: '다시 로그인 가능', body: { disabled: false } },
  promote: { label: '관리자로', confirm: '관리자 화면 접근', body: { role: 'admin' } },
  demote: { label: '일반으로', confirm: '관리자 화면 접근 해제', body: { role: 'user' } },
  // 막힌 사람은 로그인이 안 돼 스스로 탈퇴를 못 한다 — 삭제 요청(문의)을 받으면 대신(#124). 되돌릴 수 없음
  withdraw: { label: '대신 탈퇴', confirm: '이름·이메일·기록 삭제 · 되돌릴 수 없음', body: {} },
};
const WIDE = 1024;

// 26 관리자 · 사용자 목록. 크론 카드(28을 ③로 미뤄서 여기, 10-26) · 요약 3칸 · 검색 · 사용자 줄(개수만 — 기록 시각·챌린지 이름 없음).
// 막기·role 은 한 번 더 확인 + 이유(선택) → admin_actions. 줄을 누르면 그 사람 로그인 기록(29). PC(1024+)는 표, 폰은 카드.
export default function AdminUsersScreen() {
  const c = usePalette();
  const { me } = useSession();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const crons = useApi((signal) => getAdminCrons(signal));
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [summary, setSummary] = useState<AdminUsersPage['summary'] | null>(null);
  const list = usePaged<AdminUserRow>(
    (cursor, signal) =>
      getAdminUsers(q, cursor, signal).then((p) => {
        if (!cursor) setSummary(p.summary);
        return p;
      }),
    [q],
  );

  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), 300); // 칠 때마다 부르지 않게
    return () => clearTimeout(t);
  }, [input]);

  if (me && me.role !== 'admin') return <Redirect href="/settings" />;
  if (list.error instanceof ApiError && list.error.status === 404) return <Redirect href="/settings" />;
  if (list.error instanceof ApiError && list.error.status === 401) return <Redirect href="/" />;

  const warned = crons.data?.some((x) => x.warn);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <AdminHeader tab="users" title="사용자" />

        {/* 요약 3칸 */}
        <Card style={styles.summary}>
          <Cell label="사용자" value={summary?.users} />
          <Cell label="이번 주 기록" value={summary?.recordedThisWeek} />
          <Cell label="미답변 문의" value={summary?.openInquiries} onPress={() => router.replace('/admin/inquiries')} />
        </Card>

        {/* 크론 — 조용한 것(할 게 없음)과 멈춘 것을 구분 */}
        <Section title="크론">
          {!crons.data ? (
            <Loading error={crons.error} onRetry={crons.reload} />
          ) : (
            crons.data.map((x, i) => (
              <Text
                key={x.name}
                kind="xs"
                color={x.warn ? 'ink' : 'inkSub'}
                style={[styles.cron, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
              >
                {x.warn ? '⚠ ' : ''}
                {cronLine(x)}
              </Text>
            ))
          )}
          {warned ? <Warn>cron-job.org 확인 필요</Warn> : null}
        </Section>

        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="닉네임 · 이름 · 이메일"
          placeholderTextColor={c.inkSub}
          accessibilityLabel="사용자 검색"
          autoCapitalize="none"
          maxLength={50} // 서버 MaxLength(50) — 넘으면 400 이라 목록이 오류로만 남음(리뷰 10-26)
          style={[styles.input, { borderColor: c.line, color: c.ink, backgroundColor: c.surface }]}
        />

        {!list.items ? (
          <Loading error={list.error} onRetry={list.reload} />
        ) : list.items.length === 0 ? (
          <Empty title={q ? '결과 없음' : '없음'} />
        ) : (
          <View>
            {wide ? <HeadRow /> : null}
            {list.items.map((u, i) => (
              <UserRow
                key={u.id}
                u={u}
                first={i === 0 && !wide}
                wide={wide}
                self={u.id === me?.id}
                meUnknown={!me}
                onChanged={(next) =>
                  list.replace((it) => (it.id === next.id ? { ...it, ...next, challengeCount: it.challengeCount } : it))
                }
              />
            ))}
          </View>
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

function Cell({ label, value, onPress }: { label: string; value: number | undefined; onPress?: () => void }) {
  const body = (
    <>
      <Text kind="title2" num>
        {value ?? '–'}
      </Text>
      <Text kind="xs" color={onPress ? 'accent' : 'inkSub'}>
        {label}
        {onPress ? ' ›' : ''}
      </Text>
    </>
  );
  return onPress ? (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${value ?? ''}, 문의 답변 열기`}
      style={styles.cell}
    >
      {body}
    </Pressable>
  ) : (
    <View style={styles.cell}>{body}</View>
  );
}

function HeadRow() {
  const c = usePalette();
  return (
    <View style={[styles.tRow, { borderBottomColor: c.line }]}>
      {['사람', '역할', '가입', '마지막 접속', '챌린지', '동작'].map((h, i) => (
        <Text key={h} kind="xs" color="inkSub" style={COLS[i]}>
          {h}
        </Text>
      ))}
    </View>
  );
}

function UserRow({
  u,
  first,
  wide,
  self,
  meUnknown,
  onChanged,
}: {
  u: AdminUserRow;
  first: boolean;
  wide: boolean;
  self: boolean;
  meUnknown: boolean;
  onChanged: (next: AdminUserRow) => void;
}) {
  const c = usePalette();
  const [pending, setPending] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const gone = !!u.deletedAt;
  const blocked = !!u.disabledAt;
  // 세션을 아직 모르면(me 없음) 버튼을 안 보인다 — 내 줄에 막기가 잠깐 뜨지 않게. 확인창이 열려 있으면 다른 동작은 숨김(이유가 따라가지 않게)
  const actions: Action[] =
    gone || self || meUnknown || pending
      ? []
      : [
          blocked ? 'enable' : 'disable',
          u.role === 'admin' ? 'demote' : 'promote',
          ...(blocked ? (['withdraw'] as const) : []),
        ];

  const run = async () => {
    if (!pending || busy) return;
    setBusy(true);
    setErr(null);
    try {
      if (pending === 'withdraw') {
        await withdrawAdminUser(u.id, reason.trim() || undefined);
        onChanged({ ...u, deletedAt: new Date().toISOString(), name: null, email: null });
      } else {
        const next = await patchAdminUser(u.id, { ...ACTION[pending].body, reason: reason.trim() || undefined });
        onChanged({ ...u, ...next });
      }
      setPending(null);
      setReason('');
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '변경 실패');
    } finally {
      setBusy(false);
    }
  };

  const who = gone ? '탈퇴자' : u.nickname;
  const state = gone ? `탈퇴 ${mdKo(u.deletedAt!)}` : blocked ? `막힘 ${mdKo(u.disabledAt!)}` : null;
  const open = () => router.push({ pathname: '/admin/login-events', params: { userId: u.id, name: who } });
  const buttons = actions.map((a) => (
    <Button key={a} kind="text" onPress={() => setPending(a)} disabled={busy}>
      {ACTION[a].label}
    </Button>
  ));

  return (
    <View
      style={[
        styles.item,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
        (gone || blocked) && styles.faded,
      ]}
    >
      {wide ? (
        <View style={styles.tRow}>
          <Pressable
            onPress={open}
            accessibilityRole="link"
            accessibilityLabel={`${who} 로그인 기록`}
            style={[COLS[0], styles.nameCell]}
          >
            <Text kind="strong" numberOfLines={1}>
              {who}
              {self ? ' (나)' : ''}
            </Text>
            <Text kind="xs" color="inkSub" numberOfLines={1}>
              {state ?? [u.name, u.email].filter(Boolean).join(' · ')}
            </Text>
          </Pressable>
          <Text kind="sub" style={COLS[1]}>
            {gone ? '탈퇴' : u.role === 'admin' ? '관리자' : '사용자'}
          </Text>
          <Text kind="sub" num style={COLS[2]}>
            {mdKo(u.createdAt)}
          </Text>
          <Text kind="sub" style={COLS[3]}>
            {lastSeenKo(u.lastSeenAt)}
          </Text>
          <Text kind="sub" num style={COLS[4]}>
            {u.challengeCount}
          </Text>
          <View style={[COLS[5], styles.btns]}>{buttons}</View>
        </View>
      ) : (
        <>
          <Pressable
            onPress={open}
            accessibilityRole="link"
            accessibilityLabel={`${who} 로그인 기록`}
            style={styles.cardTop}
          >
            <View style={styles.titleRow}>
              <Text kind="strong" style={styles.grow} numberOfLines={1}>
                {who}
                {self ? ' (나)' : ''}
              </Text>
              <Text kind="xs" color={u.role === 'admin' ? 'accent' : 'inkSub'}>
                {gone ? '탈퇴' : u.role === 'admin' ? '관리자' : '사용자'}
              </Text>
            </View>
            <Text kind="xs" color="inkSub">
              {state ??
                `가입 ${mdKo(u.createdAt)} · 마지막 접속 ${lastSeenKo(u.lastSeenAt)} · 챌린지 ${u.challengeCount}`}
            </Text>
          </Pressable>
          {buttons.length ? <View style={styles.btns}>{buttons}</View> : null}
        </>
      )}
      {pending ? (
        <View style={[styles.confirm, { backgroundColor: c.soft }]} accessibilityLiveRegion="polite" aria-live="polite">
          <Text kind="sub">
            {who} — {ACTION[pending].label}? {ACTION[pending].confirm}
          </Text>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="이유 (선택)"
            placeholderTextColor={c.inkSub}
            maxLength={200}
            accessibilityLabel="이유"
            style={[styles.input, { borderColor: c.line, color: c.ink, backgroundColor: c.surface }]}
          />
          <View style={styles.btns}>
            <Button kind="text" onPress={() => setPending(null)} disabled={busy} style={styles.grow}>
              취소
            </Button>
            <Button kind="secondary" onPress={() => void run()} busy={busy} style={styles.grow}>
              {ACTION[pending].label}
            </Button>
          </View>
        </View>
      ) : null}
      {err ? <Warn>{err}</Warn> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: {
    paddingHorizontal: space.l,
    paddingVertical: space.xl,
    gap: space.m,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  summary: { flexDirection: 'row', gap: space.m },
  cell: { flex: 1, gap: 2, minHeight: 40 },
  cron: { paddingVertical: 6 },
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: 6,
    minHeight: 38,
    fontSize: 16,
  },
  item: { paddingVertical: space.s, gap: space.xs },
  faded: { opacity: 0.55 },
  cardTop: { gap: 2, minHeight: 40, justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  grow: { flex: 1 },
  btns: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, alignItems: 'center' },
  nameCell: { minHeight: 44, justifyContent: 'center' },
  tRow: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 44 },
  confirm: { borderRadius: radius.m, padding: space.m, gap: space.s },
});
// 표 열(PC): 사람 · 역할 · 가입 · 마지막 접속 · 챌린지 · 동작
const COLS = [
  { flex: 1, minWidth: 160 },
  { width: 56 },
  { width: 48 },
  { width: 80 },
  { width: 48 },
  { width: 220 },
] as const;
