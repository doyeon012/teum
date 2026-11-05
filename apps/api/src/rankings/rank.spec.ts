import { describe, expect, it } from 'vitest';
import { rankEntries, type Entry } from './rank.js';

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

  it('내가 쉬면 내 자리 없음', () => {
    expect(rankEntries([e('me', 0, 600, { isMe: true, resting: true })]).me).toEqual({ rank: null, rate: null });
  });
});
