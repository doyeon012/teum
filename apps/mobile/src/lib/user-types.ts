import type { components } from '@/api/schema';

import type { BlockInput } from '@/lib/api';

export type UserType = NonNullable<components['schemas']['MeDto']['types']>[number];

// 2번 생활 유형 — 칩 · 추천 챌린지는 코드 상수(화면별데이터 2번). 추천 챌린지 이름은 서버 suggestions.ts POOL 과 같게.
// (11-13 #165 도연) 칩은 직장인 · 대학생 · 고등학생 · 주부 · 프리랜서 · 자영업자 · 교대근무. 시간표 칩(+근무 · +출근 …)은 뺐고,
// 처음 시간표에 그 유형의 기본 일정(block)을 미리 깔아 둔다(근무 없이 저장하면 틈이 77시간처럼 부풀던 것 — 칩 대신 처음부터 그려 둠).
export type TypeBlock = { label: string; startMin: number; endMin: number; days: number[] };

const WEEKDAYS = [0, 1, 2, 3, 4];

export const USER_TYPE_OPTIONS: {
  key: UserType;
  label: string;
  block?: TypeBlock;
  challenges: string[];
}[] = [
  {
    key: 'worker',
    label: '직장인',
    block: { label: '근무', startMin: 540, endMin: 1080, days: WEEKDAYS },
    challenges: ['이력서', '독서', '운동'],
  },
  { key: 'student', label: '대학생', challenges: ['전공 복습', '영어', '운동'] },
  {
    key: 'highschool',
    label: '고등학생',
    block: { label: '학교', startMin: 480, endMin: 1020, days: WEEKDAYS },
    challenges: ['내신 공부', '영어', '산책'],
  },
  { key: 'homemaker', label: '주부', challenges: ['10분 스트레칭', '독서', '산책'] },
  {
    key: 'freelancer',
    label: '프리랜서',
    block: { label: '작업', startMin: 600, endMin: 1020, days: WEEKDAYS },
    challenges: ['포트폴리오', '영업 메일', '운동'],
  },
  {
    key: 'owner',
    label: '자영업자',
    block: { label: '영업', startMin: 600, endMin: 1200, days: [0, 1, 2, 3, 4, 5] },
    challenges: ['마케팅 공부', '독서', '운동'],
  },
  { key: 'shift', label: '교대근무', challenges: ['수면 리듬', '산책', '독서'] },
];

// 예전에 고른 값(지금은 칩에 없음) — 설정 줄에 이름만
const OLD_LABELS: Partial<Record<UserType, string>> = { parent: '육아' };

export const typeLabel = (k: UserType, custom?: string | null) =>
  k === 'custom' ? (custom ?? '') : (USER_TYPE_OPTIONS.find((o) => o.key === k)?.label ?? OLD_LABELS[k] ?? '');

// 처음 시간표에 깔 고정 일정 — 고른 유형 순서대로, 겹치면 앞 것만
export function typeBlocks(types: readonly string[]): BlockInput[] {
  const out: BlockInput[] = [];
  for (const o of USER_TYPE_OPTIONS) {
    if (!o.block || !types.includes(o.key)) continue;
    const { label, startMin, endMin, days } = o.block;
    const clash = out.some((b) => days.includes(b.weekday) && b.startMin < endMin && startMin < b.endMin);
    if (clash) continue;
    for (const weekday of days) out.push({ weekday, startMin, endMin, kind: 'fixed', label });
  }
  return out;
}

export const PREVIEW_NOTE: Partial<Record<UserType, string>> = {
  shift: '근무 시각은 시간표의 "근무 코드"(D·E·N·OFF)로, 매주 근무표는 이번 주에서 넣어요', // #31
};
