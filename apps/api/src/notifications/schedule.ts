// 알림 시각 계산(#29) — 순수 함수. 저장은 UTC, 계산은 KST(common/kst.ts 규칙과 같게 +9시간 고정 — 한국은 서머타임 없음).
// 채우기는 '지금 − 2시간' 이후의 가장 가까운 그 요일·정시 — 크론이 20:05 에 처음 채워도 그 주 20:00 알림을 놓치지 않게(조금 늦게 감).
import { addDays, kstDate, weekStartOf } from '../common/kst.js';
import { TIMER_NAG_HOURS, type Kind } from './kinds.js';

const H = 3_600_000;
export const FILL_GRACE_MS = 2 * H;

const kstAt = (date: string, hour: number, minute = 0, second = 0) =>
  new Date(
    `${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}+09:00`,
  );

// weekday 0=월 … 6=일
export function nextSendAt(weekday: number, hour: number, now: Date): Date {
  const from = now.getTime() - FILL_GRACE_MS;
  const monday = weekStartOf(kstDate(new Date(from)));
  for (let w = 0; w < 2; w++) {
    const t = kstAt(addDays(monday, w * 7 + weekday), hour);
    if (t.getTime() >= from) return t;
  }
  return kstAt(addDays(monday, 14 + weekday), hour); // 닿지 않음
}

// 만료: 일요일 회고·그룹 요약은 월 12:00(주 확정 — 그 뒤엔 회고 숫자가 굳음), 월요일 틈·주중 재촉은 그날 23:59:59 —
// 월요일 알림이 화요일에 가지 않게. 타이머는 따로(timerNags).
export function expiresAt(kind: Exclude<Kind, 'timer_nag'>, sendAt: Date): Date {
  const day = kstDate(sendAt);
  if (kind === 'sunday_review' || kind === 'sunday_group') return kstAt(addDays(weekStartOf(day), 7), 12);
  return kstAt(day, 23, 59, 59);
}

// 타이머 알림 둘 — 시작 + 2시간, + 4시간. 앞 것은 다음 알림 시각에 만료, 뒤 것은 + 2시간 뒤.
export function timerNags(startedAt: Date): { sendAt: Date; expiresAt: Date; hours: number }[] {
  return TIMER_NAG_HOURS.map((h, i) => ({
    hours: h,
    sendAt: new Date(startedAt.getTime() + h * H),
    expiresAt: new Date(startedAt.getTime() + (TIMER_NAG_HOURS[i + 1] ?? h + 2) * H),
  }));
}
