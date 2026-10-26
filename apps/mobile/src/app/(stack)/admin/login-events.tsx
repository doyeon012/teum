import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdminHeader } from '@/components/admin-header';
import { Button, Card, Chip, Empty, Loading, Text } from '@/components/ui';
import { ApiError, getLoginEvents, type LoginEvent } from '@/lib/api';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

type Filter = 'all' | 'success' | 'fail';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '전부' },
  { key: 'success', label: '성공' },
  { key: 'fail', label: '실패' },
];
const REASON: Record<string, string> = { google_token: '구글 토큰 불량', link_code: '연결 코드 틀림', disabled: '막힌 계정', deleted: '탈퇴한 계정' };
const CLIENT: Record<string, string> = { ios: 'iOS 앱', android: '안드로이드 앱', web: '웹' };

// 29 관리자 · 로그인 기록. 관리자 위 탭 '로그인', 또는 26번 사용자 줄에서 ?userId=&name= 으로(그 사람 것만). role 이 admin 아니면 서버가 404 → 설정으로 돌려보냄.
// 표는 PC 폭(UI방향: 관리자 표만 넓게). 커서로 '더 보기'. 기록 시각·내용은 안 나오고 로그인 사실만.
export default function LoginEventsScreen() {
  const c = usePalette();
  const { me } = useSession();
  const { userId, name } = useLocalSearchParams<{ userId?: string; name?: string }>();
  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<LoginEvent[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const inflight = useRef<AbortController | null>(null);

  // 필터가 바뀌면 처음부터, '더 보기' 는 뒤에 붙인다 — 한 함수가 둘 다(useApi 는 한 장짜리라 안 씀).
  // 요청은 한 번에 하나: 새 요청이 앞 요청(더 보기 포함)을 끊어서, 옛 필터의 응답이 새 필터 아래 붙지 않게(리뷰 10-25).
  const load = useCallback(async (f: Filter, after: string | null, who?: string) => {
    inflight.current?.abort();
    const ac = new AbortController();
    inflight.current = ac;
    setBusy(true);
    setError(null);
    if (!after) {
      setItems(null);
      setCursor(null);
    }
    try {
      const page = await getLoginEvents({ result: f === 'all' ? undefined : f, userId: who, cursor: after }, ac.signal);
      if (ac.signal.aborted) return;
      setItems((prev) => (after && prev ? [...prev, ...page.items] : page.items));
      setCursor(page.nextCursor ?? null);
    } catch (e) {
      if (ac.signal.aborted) return;
      setError(e instanceof Error ? e : new Error(String(e)));
    } finally {
      if (!ac.signal.aborted) setBusy(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => load(filter, null, userId)); // setState 는 비동기 콜백 안에서 (react-hooks/set-state-in-effect)
    return () => inflight.current?.abort();
  }, [filter, userId, load]);

  if (me && me.role !== 'admin') return <Redirect href="/settings" />;
  if (error instanceof ApiError && error.status === 404) return <Redirect href="/settings" />;
  if (error instanceof ApiError && error.status === 401) return <Redirect href="/" />; // 웹에서 로그아웃 상태로 바로 열면(settings 와 같은 규칙)

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <AdminHeader tab="logins" title="로그인 기록" sub="성공·실패 한 줄씩. 90일만 남아요. 기록 내용은 안 나와요." />
        {userId ? (
          <View style={styles.who}>
            <Text kind="sub">{name ?? '이 사람'} 것만</Text>
            <Button kind="text" onPress={() => router.setParams({ userId: undefined, name: undefined })}>
              전부 보기
            </Button>
          </View>
        ) : null}

        <View style={styles.chips}>
          {FILTERS.map((f) => (
            <Chip key={f.key} label={f.label} on={filter === f.key} onPress={() => setFilter(f.key)} />
          ))}
        </View>

        {!items ? (
          <Loading error={error} onRetry={() => void load(filter, null, userId)} />
        ) : items.length === 0 ? (
          <Empty title="아직 기록이 없어요" />
        ) : (
          <Card style={styles.table}>
            {/* 폰 폭에선 표만 가로로 넘긴다(칸을 줄이면 결과가 잘림). PC 폭에선 그냥 다 보임 */}
            <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={styles.tableInner}>
              <View style={styles.tableBody}>
                <HeaderRow />
                {items.map((e) => (
                  <EventRow key={e.id} e={e} />
                ))}
              </View>
            </ScrollView>
            {error ? (
              <Text kind="sub" color="inkSub">
                {error.message}
              </Text>
            ) : null}
            {cursor ? (
              <Button kind="secondary" onPress={() => void load(filter, cursor, userId)} busy={busy} disabled={busy} style={styles.more}>
                더 보기
              </Button>
            ) : (
              <Text kind="xs" color="inkSub" style={styles.end}>
                끝이에요
              </Text>
            )}
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function HeaderRow() {
  const c = usePalette();
  return (
    <View style={[styles.row, styles.headRow, { borderBottomColor: c.line }]}>
      <Text kind="xs" color="inkSub" style={styles.cWhen}>
        시각
      </Text>
      <Text kind="xs" color="inkSub" style={styles.cWho}>
        사람
      </Text>
      <Text kind="xs" color="inkSub" style={styles.cClient}>
        기기
      </Text>
      <Text kind="xs" color="inkSub" style={styles.cIp}>
        IP
      </Text>
      <Text kind="xs" color="inkSub" style={styles.cResult}>
        결과
      </Text>
    </View>
  );
}

function EventRow({ e }: { e: LoginEvent }) {
  const c = usePalette();
  const fail = e.result === 'fail';
  return (
    <View style={[styles.row, { borderBottomColor: c.line }]}>
      <Text kind="sub" num style={styles.cWhen}>
        {fmtWhen(e.createdAt)}
      </Text>
      <Text kind="sub" style={styles.cWho} numberOfLines={1}>
        {e.nickname ?? '(모름)'}
      </Text>
      <Text kind="sub" color="inkSub" style={styles.cClient} numberOfLines={1}>
        {fmtClient(e.client ?? null)}
      </Text>
      <Text kind="sub" color="inkSub" num style={styles.cIp}>
        {e.ip ?? '-'}
      </Text>
      <Text kind="sub" color={fail ? 'ink' : 'ok'} style={styles.cResult} numberOfLines={1}>
        {fail ? `실패 · ${REASON[e.reason ?? ''] ?? e.reason ?? ''}` : '성공'}
      </Text>
    </View>
  );
}

function fmtWhen(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fmtClient(client: string | null): string {
  if (!client) return '-';
  const [kind, ver] = client.split('/');
  return `${CLIENT[kind] ?? kind}${ver ? ` ${ver}` : ''}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingVertical: space.xl, gap: space.m, maxWidth: 960, width: '100%', alignSelf: 'center' },
  chips: { flexDirection: 'row', gap: space.s },
  who: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  table: { gap: 0, padding: space.m },
  tableInner: { minWidth: '100%' },
  tableBody: { flex: 1, minWidth: 560 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.s, borderBottomWidth: StyleSheet.hairlineWidth },
  headRow: { paddingTop: 0 },
  cWhen: { width: 88 },
  cWho: { flex: 1, minWidth: 72 },
  cClient: { width: 92 },
  cIp: { width: 96 },
  cResult: { width: 140 },
  more: { marginTop: space.m },
  end: { textAlign: 'center', paddingTop: space.m },
});
