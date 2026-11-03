import { describe, expect, it } from 'vitest';
import { msRange } from '../review/aggregate.js';
import { type MemberInput, summarize } from './group-progress.js';

const week = msRange('2026-10-19', '2026-10-25');
const rec = (s: string, e: string, qty = 1) => ({ startedAt: new Date(s), endedAt: new Date(e), qty });
const m = (o: Partial<MemberInput> & { nickname: string }): MemberInput => ({
  memberId: `m-${o.nickname}`,
  isMe: false,
  resting: false,
  target: 60,
  minSessionMinutes: null,
  records: [],
  ...o,
});

describe('그룹 진행률', () => {
  it('이름순, 달성률은 100% 에서 멈추고 소수 둘째 자리', () => {
    const r = summarize('time', false, week, [
      m({ nickname: '하늘', records: [rec('2026-10-20T07:00:00+09:00', '2026-10-20T07:20:00+09:00')] }), // 20/60
      m({ nickname: '가람', isMe: true, records: [rec('2026-10-21T07:00:00+09:00', '2026-10-21T09:00:00+09:00')] }), // 120/60 → 1
    ]);
    expect(r.members.map((x) => [x.nickname, x.rate])).toEqual([
      ['가람', 1],
      ['하늘', 0.33],
    ]);
    expect(r.average).toBe(0.66); // (1 + 0.333…)/2 = 0.666… → 내림
  });

  it('쉬는 사람·목표 전은 평균에서 빠지고, 숫자 있는 사람이 1명이면 평균 숨김', () => {
    const r = summarize('count', false, week, [
      m({ nickname: '가', target: 3, records: [rec('2026-10-20T07:00:00+09:00', '2026-10-20T07:10:00+09:00', 2)] }),
      m({ nickname: '나', resting: true }),
      m({ nickname: '다', target: null }),
      m({ nickname: '라', target: 0 }), // 목표 0(습관 0분 등)도 목표 전처럼
    ]);
    expect(r.members.map((x) => x.state)).toEqual(['ok', 'rest', 'noTarget', 'noTarget']);
    expect(r.members[0].rate).toBe(0.66); // 2/3 내림
    expect(r.average).toBeNull();
  });

  it('다 채우기 전엔 100% 가 아님(299/300 → 0.99)', () => {
    const r = summarize('time', false, week, [
      m({ nickname: '가', target: 300, records: [rec('2026-10-20T07:00:00+09:00', '2026-10-20T11:59:00+09:00')] }),
    ]);
    expect(r.members[0].rate).toBe(0.99);
  });

  it('밖으로 나가는 칸은 닉네임·나·상태·달성률 + 응원용 참여 id·오늘 내가 보낸 이모지뿐(목표·기록 시각 없음, #40)', () => {
    const r = summarize('time', false, week, [
      m({ nickname: '가', records: [rec('2026-10-20T07:00:00+09:00', '2026-10-20T07:30:00+09:00')] }),
    ]);
    expect(Object.keys(r.members[0]).sort()).toEqual(['cheeredToday', 'isMe', 'memberId', 'nickname', 'rate', 'state']);
  });
});
