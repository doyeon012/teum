import type { Measure } from '../challenges/challenge.entity.js';
import { achievedRate, type MsRange, progressOf, type Rec } from '../review/aggregate.js';

// 그룹 진행률(#39) — 순수 함수. DB 를 모른다(SQL 은 groups.service). 계산은 회고·확정과 같은 aggregate.ts 를 쓴다.
// 공개 범위: 밖으로 나가는 건 닉네임·나인지·상태·달성률(0~1)뿐. 목표 숫자·기록 시각·시간표는 여기서 이미 버린다.

export type MemberState = 'ok' | 'rest' | 'noTarget';
export type MemberInput = {
  memberId: string; // 응원 대상(#40) — challenge_members.id
  nickname: string;
  isMe: boolean;
  resting: boolean; // 그 주 쉬어가기(주 챌린지만 — 달은 한 주 쉬어도 달이 끝나지 않아서)
  target: number | null; // 이번 기간 목표(행이 없으면 null)
  minSessionMinutes: number | null;
  records: Rec[];
};
export type MemberProgress = {
  memberId: string;
  nickname: string;
  isMe: boolean;
  state: MemberState;
  rate: number | null;
  cheeredToday: string[];
};
export type ChallengeProgress = { members: MemberProgress[]; average: number | null };

// 내림 — 다 채우기 전엔 100% 로 안 보이게(299/300 이 '100%' 가 되지 않게, 리뷰 11-02)
const floor2 = (x: number) => Math.floor(x * 100 + 1e-9) / 100;

export function summarize(
  measure: Measure,
  isHabit: boolean,
  range: MsRange,
  inputs: MemberInput[],
): ChallengeProgress {
  const members = inputs
    .map((m): MemberProgress => {
      if (m.resting)
        return {
          memberId: m.memberId,
          nickname: m.nickname,
          isMe: m.isMe,
          state: 'rest',
          rate: null,
          cheeredToday: [],
        };
      const rate =
        m.target == null
          ? null
          : achievedRate(progressOf(measure, isHabit, m.minSessionMinutes, m.records, range), m.target);
      return rate == null
        ? { memberId: m.memberId, nickname: m.nickname, isMe: m.isMe, state: 'noTarget', rate: null, cheeredToday: [] }
        : { memberId: m.memberId, nickname: m.nickname, isMe: m.isMe, state: 'ok', rate, cheeredToday: [] };
    })
    .sort((a, b) => a.nickname.localeCompare(b.nickname, 'ko')); // 이름순 — 팀 안 순위 없음(기획노트). 같은 이름은 들어온 순서(SQL ORDER BY, sort 는 안정)
  const counted = members.filter((m) => m.state === 'ok').map((m) => m.rate as number);
  // 평균은 숫자가 있는 사람이 둘 이상일 때만 — 1명이면 평균이 곧 그 사람이라 숨김(화면별데이터 12). 쉬는 사람·목표 전은 빠짐.
  // 평균은 자르기 전 값으로 내고, 내보낼 때만 자른다
  const average = counted.length >= 2 ? floor2(counted.reduce((a, b) => a + b, 0) / counted.length) : null;
  return { members: members.map((m) => (m.rate === null ? m : { ...m, rate: floor2(m.rate) })), average };
}
