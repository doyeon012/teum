// 스토리보드 2번 생활 유형. 제안(추천 챌린지)에만 쓰고 챌린지에는 영향 없음(이슈 13 정책).
// 고르는 칩은 직장인 · 대학생 · 고등학생 · 주부 · 프리랜서 · 자영업자 · 교대근무(11-13 #165 도연). parent · custom 은 예전에 고른 사람 값이라 남김.
export const USER_TYPES = [
  'worker',
  'student',
  'highschool',
  'homemaker',
  'freelancer',
  'owner',
  'shift',
  'parent',
  'custom',
] as const;
export type UserType = (typeof USER_TYPES)[number];
