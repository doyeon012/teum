import { describe, expect, it } from 'vitest';
import { countRange, monthSpan } from './period.js';

describe('monthSpan · countRange — 달은 목요일 규칙 주로 센다(#124)', () => {
  it('2025-10: 목요일이 10월인 주 = 9/29(목 10/2) ~ 10/27(목 10/30) → 9/29 ~ 11/2', () => {
    expect(monthSpan('2025-10-01')).toEqual({ start: '2025-09-29', end: '2025-11-02' });
  });
  it('2026-11: 1일이 일요일 — 첫 주는 11/2(목 11/5), 마지막은 11/23 주(11/30 주의 목요일은 12/3) → 11/2 ~ 11/29', () => {
    expect(monthSpan('2026-11-01')).toEqual({ start: '2026-11-02', end: '2026-11-29' });
  });
  it('주는 그대로, 달은 monthSpan', () => {
    expect(countRange('week', { start: '2026-11-02', end: '2026-11-08' })).toEqual({
      start: '2026-11-02',
      end: '2026-11-08',
    });
    expect(countRange('month', { start: '2026-12-01', end: '2026-12-31' })).toEqual(monthSpan('2026-12-01'));
  });
});
