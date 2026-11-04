import type { components } from '@/api/schema';

export type UserType = NonNullable<components['schemas']['MeDto']['types']>[number];

// 스토리보드 2번 "나는?" — 칩·미리보기는 코드 상수(화면별데이터 2번).
// 시간표 칩은 3번(#14)에서 쓴다. 추천 챌린지는 직장인만 스토리보드에 있고 나머지는 임시(써보고 정할 것).
// 칩 = 미리 채운 시트 바로가기. block 이 없으면(수업) 그리드에 직접 그리게 안내만.
// 공강은 틈이라, 점심은 기본 생활에 있어서 칩이 없다. 출퇴근은 틈이지만 '출퇴근 틈'으로 묶으려고 적는다(COMMUTE_CHIP, 유형 무관).
export type TimetableChip = {
  label: string;
  kind?: 'fixed' | 'commute';
  block?: { days: number[]; startMin: number; endMin: number }; // days 0=월…6=일, KST 분
};

const WEEKDAYS = [0, 1, 2, 3, 4];

// 모두에게 보이는 칩. 출근 08–09 · 퇴근 18–19 두 블록(10-23 grill Q9).
export const COMMUTE_CHIPS: TimetableChip[] = [
  { label: '출근', kind: 'commute', block: { days: WEEKDAYS, startMin: 480, endMin: 540 } },
  { label: '퇴근', kind: 'commute', block: { days: WEEKDAYS, startMin: 1080, endMin: 1140 } },
];

export const USER_TYPE_OPTIONS: {
  key: UserType;
  label: string;
  timetableChips: TimetableChip[];
  challenges: string[];
}[] = [
  {
    key: 'worker',
    label: '직장인',
    timetableChips: [{ label: '근무', block: { days: WEEKDAYS, startMin: 540, endMin: 1080 } }],
    challenges: ['이력서', '독서', '운동'],
  },
  { key: 'student', label: '학생', timetableChips: [{ label: '수업' }], challenges: ['전공 복습', '영어', '운동'] },
  { key: 'shift', label: '교대근무', timetableChips: [], challenges: ['수면 리듬', '산책', '독서'] },
  {
    key: 'parent',
    label: '육아',
    timetableChips: [
      { label: '등원', block: { days: WEEKDAYS, startMin: 510, endMin: 570 } },
      { label: '하원', block: { days: WEEKDAYS, startMin: 960, endMin: 1020 } },
    ],
    challenges: ['10분 스트레칭', '책 한 쪽', '일기'],
  },
  {
    key: 'freelancer',
    label: '프리랜서',
    timetableChips: [{ label: '작업', block: { days: WEEKDAYS, startMin: 600, endMin: 1020 } }],
    challenges: ['포트폴리오', '영업 메일', '운동'],
  },
  { key: 'custom', label: '+ 직접', timetableChips: [], challenges: [] },
];

export const PREVIEW_NOTE: Partial<Record<UserType, string>> = {
  shift: '근무 시각은 오른쪽 끝 "근무 코드"(D·E·N·OFF)로, 매주 근무표는 이번 주 탭에서 넣어요', // #31
  parent: '육아를 고르면 10~20분 짧은 틈에 맞는 제안이 와요',
};
