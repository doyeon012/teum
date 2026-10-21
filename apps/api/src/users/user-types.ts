// 스토리보드 2번 "나는?" 유형 6개. 제안(시간표 칩·추천 챌린지)에만 쓰고 챌린지에는 영향 없음(이슈 13 정책).
export const USER_TYPES = ['worker', 'student', 'shift', 'parent', 'freelancer', 'custom'] as const;
export type UserType = (typeof USER_TYPES)[number];
