import { describe, expect, it } from 'vitest';
import { addDays, kstDate, kstWeekStart, parseWeek, weekStartOf } from './kst.js';

describe('kst', () => {
  it('UTC 자정 직전은 KST 로 다음 날', () => {
    expect(kstDate(new Date('2026-10-18T15:30:00Z'))).toBe('2026-10-19');
  });

  it('주 시작은 월요일 — 일요일은 그 전 월요일, 월요일은 그대로', () => {
    expect(weekStartOf('2026-10-25')).toBe('2026-10-19'); // 일
    expect(weekStartOf('2026-10-19')).toBe('2026-10-19'); // 월
    expect(weekStartOf('2026-10-22')).toBe('2026-10-19'); // 목
    expect(kstWeekStart(new Date('2026-10-18T15:30:00Z'))).toBe('2026-10-19'); // KST 월 00:30
    expect(kstWeekStart(new Date('2026-10-18T14:30:00Z'))).toBe('2026-10-12'); // KST 일 23:30
  });

  it('addDays 는 달·해를 넘긴다', () => {
    expect(addDays('2026-12-29', 7)).toBe('2027-01-05');
  });

  it('parseWeek: current · 월요일만 · 지난 52주 ~ 다음 주', () => {
    const now = new Date('2026-10-22T03:00:00Z'); // KST 목 12:00, 이번 주 10-19
    expect(parseWeek('current', now)).toBe('2026-10-19');
    expect(parseWeek('2026-10-26', now)).toBe('2026-10-26'); // 다음 주
    expect(parseWeek('2026-11-02', now)).toBeNull(); // 다다음 주
    expect(parseWeek('2026-10-20', now)).toBeNull(); // 화요일
    expect(parseWeek('2025-10-20', now)).toBe('2025-10-20'); // 52주 전
    expect(parseWeek('2025-10-13', now)).toBeNull(); // 53주 전
    expect(parseWeek('2026-13-01', now)).toBeNull();
    expect(parseWeek('abc', now)).toBeNull();
  });
});
