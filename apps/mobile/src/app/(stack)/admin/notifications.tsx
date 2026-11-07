// 28 관리자 · 알림 큐(#29) — 크론이 제대로 도는지, 알림이 두 번 가거나 안 가지 않는지 보는 화면. 알림은 종류·시각만(기록 내용 없음).
// 위: 발송 크론(매시, 2시간 넘게 안 돌았거나 실패면 경고) · 최근 24시간 보냄·대기·실패. 아래: 상태별 목록 + 다시 보내기·취소(만료면 다시 보내기 없음).
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdminHeader } from '@/components/admin-header';
import { Button, Card, Chip, Empty, Loading, Text } from '@/components/ui';
import { cronLine } from '@/lib/admin';
import { ApiError, changeAdminNotification, getAdminNotifications } from '@/lib/api';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

type Status = 'pending' | 'failed' | 'sent' | 'canceled';
const STATUSES: { key: Status; label: string }[] = [
  { key: 'pending', label: '대기' },
  { key: 'failed', label: '실패' },
  { key: 'sent', label: '보냄' },
  { key: 'canceled', label: '취소' },
];
const KIND: Record<string, string> = {
  sunday_review: '일요일 회고',
  monday_gap: '월요일 틈',
  timer_nag: '타이머',
  sunday_group: '그룹 요약',
  midweek_nudge: '주중 재촉',
};
const WHY: Record<string, string> = {
  DeviceNotRegistered: '기기에서 앱이 지워짐(구독 삭제됨)',
  no_device: '받을 기기 없음',
  expired: '만료',
  timer_stopped: '타이머 꺼짐',
  not_needed: '보낼 필요 없음',
  admin: '관리자 취소',
  timeout: '시간 초과(다시 보내면 돼요)',
};
const when = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 9 * 3_600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

export default function AdminNotificationsScreen() {
  const c = usePalette();
  const [status, setStatus] = useState<Status>('pending');
  const list = useApi((signal) => getAdminNotifications(status, signal), [status]);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  if (list.error instanceof ApiError && (list.error.status === 404 || list.error.status === 401))
    return <Redirect href="/settings" />;
  const act = async (id: string, action: 'resend' | 'cancel') => {
    if (busy) return;
    setBusy(id);
    setNote(null);
    try {
      await changeAdminNotification(id, action);
      setNote(action === 'resend' ? '다시 보낼게요(다음 크론)' : '취소했어요');
      list.reload();
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : '바꾸지 못했어요');
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <AdminHeader tab="notifications" title="알림 큐" sub="종류·시각만 보여요 · 보낸 건 30일 뒤 지워져요" />
        {!list.data ? (
          <Loading error={list.error} onRetry={list.reload} />
        ) : (
          <>
            <Card>
              <Text kind="sub" color={list.data.cron.warn ? 'accent' : 'inkSub'}>
                {list.data.cron.warn ? '⚠ ' : ''}
                {cronLine(list.data.cron)}
              </Text>
              <Text kind="sub" num>
                최근 24시간 · 보냄 {list.data.counts.sent} · 대기 {list.data.counts.pending} · 실패{' '}
                {list.data.counts.failed}
              </Text>
            </Card>
            <View style={styles.chips} accessibilityRole="tablist">
              {STATUSES.map((s) => (
                <Chip key={s.key} label={s.label} on={status === s.key} onPress={() => setStatus(s.key)} />
              ))}
            </View>
            {note ? (
              <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
                {note}
              </Text>
            ) : null}
            {list.data.items.length === 0 ? (
              <Empty
                title="없어요"
                body={status === 'pending' ? '보낼 알림이 아직 없어요' : '이 상태의 알림이 없어요'}
              />
            ) : (
              <View>
              {list.data.items.map((n, i) => (
                <View key={n.id} style={[styles.item, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
                  <View style={styles.row}>
                    <Text kind="strong" style={styles.grow}>
                      {KIND[n.kind] ?? n.kind}
                    </Text>
                    <Text kind="sub" color="inkSub">
                      {n.nickname}
                    </Text>
                  </View>
                  <Text kind="xs" color="inkSub" num>
                    {when(n.sendAt as unknown as string)} 예정 · {n.attempts}번 시도
                    {n.sentAt ? ` · ${when(n.sentAt as unknown as string)} 보냄` : ''}
                    {n.expired ? ' · 만료' : ''}
                  </Text>
                  {n.lastError ? (
                    <Text kind="xs" color="inkSub">
                      {WHY[n.lastError] ?? n.lastError}
                    </Text>
                  ) : null}
                  {n.status === 'failed' || n.status === 'canceled' || n.status === 'pending' ? (
                    <View style={styles.rowEnd}>
                      {(n.status === 'failed' || n.status === 'canceled') && !n.expired ? (
                        <Button kind="text" onPress={() => void act(n.id, 'resend')} busy={busy === n.id}>
                          다시 보내기
                        </Button>
                      ) : null}
                      {n.status !== 'canceled' ? (
                        <Button kind="text" onPress={() => void act(n.id, 'cancel')} busy={busy === n.id}>
                          취소
                        </Button>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: {
    paddingHorizontal: space.l,
    paddingTop: space.l,
    paddingBottom: space.xl,
    gap: space.m,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  item: { paddingVertical: space.s, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.s },
  grow: { flex: 1 },
});
