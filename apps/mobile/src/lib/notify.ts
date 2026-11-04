// 알림 설정 표시용(#28). 알림은 딱 5개(서버 kinds.ts) — 무엇을 언제 보내는지 다 보여 주고 허락받는다(스토리보드 5).
const DAYS = ['월', '화', '수', '목', '금', '토', '일'];

export const KIND_TEXT: Record<string, { title: string; example: string }> = {
  sunday_review: { title: '일요일 회고', example: '"이번 주 돌아볼까요?"' },
  monday_gap: { title: '월요일 틈', example: '"이번 주 틈은 26시간이에요"' },
  timer_nag: { title: '타이머', example: '2시간 넘으면 "아직 하고 있어요?" · 4시간에 한 번 더, 그 뒤엔 안 보내요' },
  sunday_group: { title: '그룹 요약', example: '"아침반 4명 중 3명이 이번 주 기록했어요" · 그룹이 있을 때만' },
  midweek_nudge: { title: '주중 재촉', example: '"남은 틈 14시간 · 남은 목표 채워 볼까요?" · 기본 꺼짐' },
};

// '일 20시' — 시각 없는 타이머는 null
export function whenText(weekday: number | null, hour: number | null): string | null {
  if (weekday === null || hour === null) return null;
  return `${DAYS[weekday]} ${hour}시`;
}

// 설정 18번 한 줄 — 켜진 것만 '일 20시 회고 · 월 7시 틈 · 타이머'
export function prefsSummary(
  prefs: { kind: string; enabled: boolean; weekday: number | null; hour: number | null }[],
): string {
  const on = prefs.filter((p) => p.enabled);
  if (on.length === 0) return '모두 꺼짐';
  return on
    .map((p) => {
      const short =
        {
          sunday_review: '회고',
          monday_gap: '틈',
          timer_nag: '타이머',
          sunday_group: '그룹 요약',
          midweek_nudge: '재촉',
        }[p.kind] ?? p.kind;
      const w = whenText(p.weekday, p.hour);
      return w ? `${w} ${short}` : short;
    })
    .join(' · ');
}

// 정시 바꾸기 — 0~23 을 돈다
export function stepHour(hour: number, d: number): number {
  return (((hour + d) % 24) + 24) % 24;
}

// 알림 data.url 이 앱 안 경로인지(#90) — '/' 하나로 시작, '//'·'/\\'(외부 링크로 열림) 아님
export function isAppPath(url: unknown): url is string {
  return typeof url === 'string' && /^\/(?![/\\])/.test(url);
}
