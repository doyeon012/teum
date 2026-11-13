// 앱 제안 1개(#35, 8번 '틈이 제안해요') — 순수 함수. 유형·이미 있는 챌린지·남은 틈·이번 주 거절을 보고 하나만, 강제 없음.
// 후보 표는 서버 한 곳(폰 user-types.ts 의 첫 주 추천 3개와 이름이 같게 — 첫 주는 그 3개, 그 뒤 주마다 이 1개).
// 목표: 시간 = 남은 틈(이번 주 틈 − 쓰기로 한 것)의 10%를 30분 단위(최소 30분, 최대 5시간), 달 챌린지는 그 4배. 횟수·습관은 표의 값.
// 고르기는 그 주 안에서 흔들리지 않게 주 날짜로 정함(새로고침마다 바뀌지 않게). 남은 틈이 1시간 안 되면 시간 챌린지는 안 냄.
import type { Measure, Period } from './challenge.entity.js';

export type Candidate = {
  key: string; // 거절 키 'suggest:<key>'
  name: string;
  measure: Measure;
  isHabit: boolean;
  period: Period;
  category: string; // 기본 대분류 이름(사람마다 id 가 달라서 이름으로 찾음)
  count?: number; // 횟수·습관 목표
};

const c = (key: string, name: string, category: string, o: Partial<Candidate> = {}): Candidate => ({
  key,
  name,
  category,
  measure: 'time',
  isHabit: false,
  period: 'week',
  ...o,
});

const READ = c('reading', '독서', '자기계발');
const WORKOUT = c('workout', '운동', '운동');
const WALK = c('walk', '산책', '운동', { measure: 'count', count: 3 });
const AI = c('ai_trend', 'AI 동향', '자기계발');

export const POOL: Record<string, Candidate[]> = {
  worker: [c('resume', '이력서', '커리어'), READ, WORKOUT, AI],
  student: [c('major_review', '전공 복습', '자기계발'), c('english', '영어', '자기계발'), WORKOUT, READ],
  shift: [c('sleep_rhythm', '수면 리듬', '건강', { measure: 'count', isHabit: true, count: 5 }), WALK, READ],
  parent: [
    c('stretch', '10분 스트레칭', '운동', { measure: 'count', isHabit: true, count: 5 }),
    c('one_page', '책 한 쪽', '취미', { measure: 'count', isHabit: true, count: 5 }),
    c('diary', '일기', '취미', { measure: 'count', isHabit: true, count: 3 }),
  ],
  freelancer: [
    c('portfolio', '포트폴리오', '커리어', { period: 'month' }),
    c('sales_mail', '영업 메일', '커리어', { measure: 'count', count: 5 }),
    WORKOUT,
  ],
  highschool: [c('school_study', '내신 공부', '자기계발'), c('english', '영어', '자기계발'), WALK],
  homemaker: [c('stretch', '10분 스트레칭', '운동', { measure: 'count', isHabit: true, count: 5 }), READ, WALK],
  owner: [c('marketing', '마케팅 공부', '커리어'), READ, WORKOUT],
  any: [READ, WALK, AI],
};

export type Suggestion = Candidate & { target: number };

export function suggest(input: {
  types: string[] | null;
  existingNames: string[]; // 끝내지 않은 내 챌린지 이름
  dismissed: Set<string>; // 이번 주 거절한 키
  gapMinutes: number | null; // 이번 주 틈(시간표 없으면 null)
  usedMinutes: number; // 쓰기로 한 틈
  weekStart: string;
}): Suggestion | null {
  const types = (input.types ?? []).filter((t) => POOL[t]);
  const pool = [...new Map([...types.flatMap((t) => POOL[t]), ...POOL.any].map((x) => [x.key, x])).values()];
  const have = new Set(input.existingNames.map((n) => n.trim()));
  const left = input.gapMinutes === null ? null : Math.max(0, input.gapMinutes - input.usedMinutes);
  const ok = pool.filter(
    (x) =>
      !have.has(x.name) &&
      !input.dismissed.has(`suggest:${x.key}`) &&
      (x.measure !== 'time' || x.isHabit || (left !== null && left >= 60)),
  );
  if (ok.length === 0) return null;
  const pick = ok[weekIndex(input.weekStart) % ok.length];
  if (pick.measure !== 'time' || pick.isHabit) return { ...pick, target: pick.count ?? 3 };
  const week = Math.min(300, Math.max(30, Math.round(((left as number) * 0.1) / 30) * 30));
  return { ...pick, target: pick.period === 'month' ? week * 4 : week };
}

function weekIndex(weekStart: string): number {
  return Math.round(Date.parse(`${weekStart}T00:00:00Z`) / (7 * 86_400_000));
}
