// 알림은 딱 5개(기획노트 10-21, 11-03). 이 밖의 알림은 보내지 않는다.
export const KINDS = ['sunday_review', 'monday_gap', 'timer_nag', 'sunday_group', 'midweek_nudge'] as const;
export type Kind = (typeof KINDS)[number];

// 기본값 — 설정 행이 없으면 이것. 요일 0=월 … 6=일(KST), 정시. 타이머는 시각 없음(시작 + 2·4시간). 주중 재촉은 기본 꺼짐.
export const DEFAULTS: Record<Kind, { enabled: boolean; weekday: number | null; hour: number | null }> = {
  sunday_review: { enabled: true, weekday: 6, hour: 20 },
  monday_gap: { enabled: true, weekday: 0, hour: 7 },
  timer_nag: { enabled: true, weekday: null, hour: null },
  sunday_group: { enabled: true, weekday: 6, hour: 21 },
  midweek_nudge: { enabled: false, weekday: 3, hour: 20 },
};

export const TIMER_NAG_HOURS = [2, 4] as const; // 2시간·4시간에 최대 2번
