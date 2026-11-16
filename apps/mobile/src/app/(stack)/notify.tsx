// 5 알림 받기 · 18 설정의 알림 · 22 알림 거부(#28) — 한 화면. ?first=1 이면 처음 한 번(시간표 저장 뒤, 앱만) — '나중에'가 이번 주 틈으로.
// 위: 이 기기 상태(웹이면 '알림은 앱에서', 허용·거부·아직 — 거부면 설정 앱에서 켜는 방법). 아래: 알림 5개 켜기·끄기·정시(요일은 고정).
// 알림은 딱 5개 — 무엇을 언제 보내는지 다 보여 주고 허락받는다(스토리보드 5). 설정 저장은 서버(PUT /notification-prefs), 기기 허용 여부는 저장하지 않음(기기가 기준).
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Chip, Loading, Pressable, ScreenHeader, Section, Text } from '@/components/ui';
import { ApiError, getNotificationPrefs, type NotificationPref, putNotificationPrefs, sendTestPush } from '@/lib/api';
import { KIND_TEXT, stepHour, whenText } from '@/lib/notify';
import { enablePush, type PushState, pushState, savedPushToken } from '@/lib/push';
import { radius, space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

const WHY: Record<string, string> = {
  denied: '알림 꺼짐 · 설정 앱 › 틈 › 알림',
  'no-project': '이 빌드는 알림 미지원',
  simulator: '시뮬레이터 미지원',
  unsupported: '앱에서만 가능',
};

export default function NotifyScreen() {
  const c = usePalette();
  const params = useLocalSearchParams<{ first?: string }>();
  const first = params.first === '1';
  const prefs = useApi((signal) => getNotificationPrefs(signal));
  const [device, setDevice] = useState<PushState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const readDevice = useCallback(() => {
    void pushState().then(setDevice);
  }, []);
  useEffect(readDevice, [readDevice]);
  // 22 — 설정 앱에서 허용하고 돌아오면 기기 값을 다시 읽는다(#124). 허용으로 바뀌었으면 '알림 켜기'가 보여 한 번 눌러 등록
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') readDevice();
    });
    return () => sub.remove();
  }, [readDevice]);

  if (prefs.error instanceof ApiError && prefs.error.status === 401) return <Redirect href="/" />;
  const web = Platform.OS === 'web';
  const subscribed = !web && device === 'granted' && !!savedPushToken() && (prefs.data?.devices ?? 0) > 0;

  const run = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : '오프라인');
    } finally {
      setBusy(null);
    }
  };
  const turnOn = () =>
    run('on', async () => {
      const r = await enablePush();
      readDevice();
      if (r.ok) {
        prefs.reload();
        if (first) router.replace('/week');
      } else setNote(WHY[r.reason] ?? `켜기 실패 · ${r.message ?? ''}`);
    });
  const save = (p: NotificationPref, patch: { enabled?: boolean; hour?: number }) =>
    run(p.kind, async () => {
      await putNotificationPrefs([
        {
          kind: p.kind,
          enabled: patch.enabled ?? p.enabled,
          ...(p.hour !== null ? { hour: patch.hour ?? p.hour } : {}),
        },
      ]);
      prefs.reload();
    });
  const test = () =>
    run('test', async () => {
      const r = await sendTestPush();
      setNote(r.sent ? `보냄 (${r.sent}대)` : '켠 기기 없음');
    });

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <ScreenHeader title="알림" back={first ? undefined : { fallback: '/settings' }} />

        {/* 이 기기 상태 */}
        <Section title="이 기기">
          <View style={styles.device}>
            {web ? (
              <Text kind="sub" color="inkSub">
                {WHY.unsupported}
              </Text>
            ) : device === null ? (
              <Text kind="sub" color="inkSub">
                확인하는 중…
              </Text>
            ) : subscribed ? (
              <View style={styles.row}>
                <Text kind="strong" style={styles.grow}>
                  이 폰 · 켜짐
                </Text>
                <Button kind="text" onPress={() => void test()} busy={busy === 'test'}>
                  테스트 알림
                </Button>
              </View>
            ) : device === 'denied' ? (
              <>
                <Text kind="sub">{WHY.denied}</Text>
                <Button kind="secondary" onPress={() => void Linking.openSettings()}>
                  설정 앱 열기
                </Button>
              </>
            ) : (
              <Button onPress={() => void turnOn()} busy={busy === 'on'}>
                알림 켜기
              </Button>
            )}
            {note ? (
              <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
                {note}
              </Text>
            ) : null}
          </View>
        </Section>

        {/* 알림 5개 — 한 줄씩: 이름 + 예시 · 오른쪽 켜짐/꺼짐 · 켜졌을 때만 시각 조절 */}
        {!prefs.data ? (
          <Loading error={prefs.error} onRetry={prefs.reload} />
        ) : (
          <Section title="받을 알림">
            {prefs.data.prefs.map((p, i) => {
              const t = KIND_TEXT[p.kind];
              const when = whenText(p.weekday, p.hour);
              return (
                <View
                  key={p.kind}
                  style={[styles.item, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}
                >
                  <View style={styles.row}>
                    <View style={styles.grow}>
                      <Text kind="strong" numberOfLines={1}>
                        {t?.title ?? p.kind}
                      </Text>
                      {t?.example ? (
                        <Text kind="xs" color="inkSub">
                          {t.example}
                        </Text>
                      ) : null}
                    </View>
                    <Chip
                      label={p.enabled ? '켜짐' : '꺼짐'}
                      on={p.enabled}
                      onPress={() => void save(p, { enabled: !p.enabled })}
                    />
                  </View>
                  {p.enabled && when && p.hour !== null ? (
                    <View style={styles.row}>
                      <Text kind="sub" color="inkSub" num style={styles.grow}>
                        {when}
                      </Text>
                      <Pressable
                        onPress={() => void save(p, { hour: stepHour(p.hour as number, -1) })}
                        disabled={busy === p.kind}
                        hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                        accessibilityRole="button"
                        accessibilityLabel={`${t?.title} 한 시간 앞으로`}
                        style={[styles.step, { backgroundColor: c.soft }]}
                      >
                        <Text kind="strong" color="accent">
                          −
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void save(p, { hour: stepHour(p.hour as number, 1) })}
                        disabled={busy === p.kind}
                        hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                        accessibilityRole="button"
                        accessibilityLabel={`${t?.title} 한 시간 뒤로`}
                        style={[styles.step, { backgroundColor: c.soft }]}
                      >
                        <Text kind="strong" color="accent">
                          +
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Section>
        )}

        {first ? (
          <Button kind="text" onPress={() => router.replace('/week')}>
            나중에
          </Button>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.xl, gap: space.xl },
  device: { gap: space.s, paddingTop: space.xs },
  item: { gap: space.xs, paddingVertical: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  grow: { flex: 1 },
  step: { width: 40, height: 32, borderRadius: radius.m, alignItems: 'center', justifyContent: 'center' },
});
