// 손맛(11-12 도연 '재미 요소') — 기록 한 번에 진동 한 번. 웹 · 끈 기기에선 조용히 아무것도 안 함(화면 변화가 늘 같이 있음).
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const on = Platform.OS === 'ios' || Platform.OS === 'android';

// 기록 저장(+15분 · +1회) — 가벼운 톡
export function tapFeel(): void {
  if (on) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

// 목표 달성 · 오늘 틈 다 채움 · 친구 앞지름 — 성공
export function successFeel(): void {
  if (on) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}
