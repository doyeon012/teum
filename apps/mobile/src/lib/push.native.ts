// 앱 푸시(#28) — 기기 허용 → Expo 푸시 토큰 → 서버 구독(PUT /push-subscriptions). 토큰은 이 기기 kv 에 두고 로그아웃·끄기 때 서버에서 지운다.
// Expo 토큰에는 EAS 프로젝트 id 가 필요하다(app.json extra.eas.projectId — 앱 빌드 #27 에서 eas init). 없으면 'no-project'.
// 원격 푸시는 Expo Go 에서 안 된다(SDK 53+) — 개발용 빌드에서 확인(#27). 시뮬레이터도 안 됨.
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { deletePushSubscription, putPushSubscription } from '@/lib/api';
import { kvDelete, kvGet, kvSet } from '@/lib/kv';
import { isAppPath } from '@/lib/notify';

export type PushState = 'unsupported' | 'undetermined' | 'denied' | 'granted';
export type EnableResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported' | 'denied' | 'no-project' | 'simulator' | 'error'; message?: string };
const KEY = 'teum.pushToken';

// 앱이 켜져 있을 때 온 알림도 위에 보이게
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function pushState(): Promise<PushState> {
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

export function savedPushToken(): string | null {
  return kvGet(KEY);
}

// '알림 켜기' — 처음 누를 때만 기기 허용 창(스토리보드 5). 허용되면 토큰을 서버에 저장.
export async function enablePush(): Promise<EnableResult> {
  if (!Device.isDevice) return { ok: false, reason: 'simulator' };
  const cur = await Notifications.getPermissionsAsync();
  const p = cur.granted || !cur.canAskAgain ? cur : await Notifications.requestPermissionsAsync();
  if (!p.granted) return { ok: false, reason: 'denied' };
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: '틈 알림',
      importance: AndroidImportance.DEFAULT,
    });
  }
  const projectId =
    (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
    Constants.easConfig?.projectId;
  if (!projectId) return { ok: false, reason: 'no-project' };
  try {
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await putPushSubscription(token, Platform.OS === 'ios' ? 'ios' : 'android');
    kvSet(KEY, token);
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: 'error', message: (e as Error).message };
  }
}

// 로그아웃·이 기기 끄기 — 서버 구독을 지우고 저장한 토큰도. 실패해도(이미 지워짐 등) 기기 쪽은 지운다
export async function disablePush(): Promise<void> {
  const token = kvGet(KEY);
  if (!token) return;
  try {
    await deletePushSubscription(token);
  } catch {
    // 404(이미 없음)·오프라인 — 발송 크론이 DeviceNotRegistered 로도 정리함
  }
  kvDelete(KEY);
}

// 알림 data.url 이 앱 안 경로인지 — '//x' 는 expo-router 가 https://x 외부 링크로 열어 막는다(#90)
// 알림을 눌러 열면 그 화면으로(data.url — 서버가 넣음: /review · /week · /today · /challenges)
export function usePushRouting(): void {
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const url = (r.notification.request.content.data as { url?: string } | undefined)?.url;
      if (isAppPath(url)) router.push(url as Href);
    });
    return () => sub.remove();
  }, []);
}
