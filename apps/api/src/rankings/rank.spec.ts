import { describe, expect, it } from 'vitest';
import { rankChange, rankEntries, rankMap, unrankedOf, type Entry } from './rank.js';

const e = (userId: string, filled: number, gap: number, more: Partial<Entry> = {}): Entry => ({
  userId,
  nickname: userId,
  filled,
  gap,
  resting: false,
  hidden: false,
  isMe: false,
  ...more,
});

describe('rankEntries — 채움률 순위(#124)', () => {
  it('채움률 높은 순, 100%에서 멈춤, 같은 %면 같은 순위', () => {
    const r = rankEntries([
      e('지은', 700, 600),
      e('민수', 486, 600),
      e('도연', 432, 600, { isMe: true }),
      e('하늘', 435, 600),
    ]);
    expect(r.items.map((x) => [x.nickname, x.rank, Math.floor(x.rate * 100)])).toEqual([
      ['지은', 1, 100],
      ['민수', 2, 81],
      ['도연', 3, 72],
      ['하늘', 3, 72],
    ]);
    expect(r.me).toEqual({ rank: 3, rate: 0.72 });
  });

  it('쉬는 사람·틈 0 은 빠지고, 숨긴 사람은 목록·순위 계산에서 빠짐 — 내가 숨겨도 내 자리는 보임', () => {
    const r = rankEntries([
      e('a', 600, 600, { hidden: true }),
      e('b', 300, 600, { resting: true }),
      e('c', 0, 0),
      e('me', 300, 600, { isMe: true, hidden: true }),
      e('d', 450, 600),
    ]);
    expect(r.items.map((x) => x.nickname)).toEqual(['d']);
    expect(r.me.rank).toBe(2);
  });

  it('순위에 없는 사람(11-17 #165) — 주 행 없음(틈 0) · 쉼은 이름순으로, 나 · 숨긴 사람은 빼고', () => {
    const list = [
      e('하늘', 0, 0),
      e('나', 0, 0, { isMe: true }),
      e('가람', 300, 600, { resting: true }),
      e('숨김', 0, 0, { hidden: true }),
      e('지은', 300, 600),
    ];
    expect(unrankedOf(list).map((x) => x.nickname)).toEqual(['가람', '하늘']);
  });

  it('내가 쉬면 내 자리 없음', () => {
    expect(rankEntries([e('me', 0, 600, { isMe: true, resting: true })]).me).toEqual({ rank: null, rate: null });
  });
});

describe('rankChange — 지난주 대비(#153)', () => {
  it('올라가면 양수, 내려가면 음수, 지난주 순위 없으면 null', () => {
    expect(rankChange(3, 4)).toBe(1);
    expect(rankChange(2, 1)).toBe(-1);
    expect(rankChange(2, 2)).toBe(0);
    expect(rankChange(2, undefined)).toBeNull();
    expect(rankChange(null, 3)).toBeNull();
  });
  it('rankMap 은 숨긴 나도 담는다', () => {
    const r = rankEntries([e('me', 300, 600, { isMe: true, hidden: true }), e('d', 450, 600)]);
    expect(rankMap(r, 'me')).toEqual(
      new Map([
        ['d', 1],
        ['me', 2],
      ]),
    );
  });
});
