// 화면에 보일 '덤' 기능 스위치(#139, 11-08 도연: 지인 검증 동안 핵심 루프만 보이게).
// 코드·API·데이터는 그대로 — 여기 false 면 들어가는 입구(버튼·칸·줄)만 숨긴다. 다시 열 땐 true 로.
export const FEATURES = {
  monthlyGoals: false, // 월간 목표 · 월 회고(#37)
  suggestion: false, // '틈이 제안해요' 앱 제안(#35)
  shifts: false, // 교대 근무 코드 · 이번 주 근무표(#31)
  multiTimetable: false, // 시간표 여러 개 · 이번 주 시간표 바꾸기(#32)
  advancedMeasures: false, // 습관 · 횟수+최소(만들기 '어떻게 셀까요' 는 총 시간 · 횟수만)
  linkCode: false, // 웹 '앱에 연결' 코드(#81, 앱 빌드 전)
} as const;
