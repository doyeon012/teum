import type { components } from '@/api/schema';

export type UserType = NonNullable<components['schemas']['MeDto']['types']>[number];

// 스토리보드 2번 "나는?" — 칩·미리보기는 코드 상수(화면별데이터 2번).
// 시간표 칩은 3번(#14)에서 그대로 쓴다. 추천 챌린지는 직장인만 스토리보드에 있고 나머지는 임시(써보고 정할 것).
export const USER_TYPE_OPTIONS: {
  key: UserType;
  label: string;
  timetableChips: string[];
  challenges: string[];
}[] = [
  { key: 'worker', label: '직장인', timetableChips: ['근무', '출퇴근', '점심'], challenges: ['이력서', '독서', '운동'] },
  { key: 'student', label: '학생', timetableChips: ['수업', '공강'], challenges: ['전공 복습', '영어', '운동'] },
  { key: 'shift', label: '교대근무', timetableChips: ['근무 코드 D/E/N/OFF'], challenges: ['수면 리듬', '산책', '독서'] },
  { key: 'parent', label: '육아', timetableChips: ['등원', '하원'], challenges: ['10분 스트레칭', '책 한 쪽', '일기'] },
  { key: 'freelancer', label: '프리랜서', timetableChips: ['작업', '미팅'], challenges: ['포트폴리오', '영업 메일', '운동'] },
  { key: 'custom', label: '+ 직접', timetableChips: [], challenges: [] },
];

export const PREVIEW_NOTE: Partial<Record<UserType, string>> = {
  shift: '교대근무를 고르면 시간표 대신 근무 코드(D/E/N/OFF)를 정해요',
  parent: '육아를 고르면 10~20분 짧은 틈에 맞는 제안이 와요',
};
