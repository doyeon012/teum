import { describe, expect, it } from 'vitest';
import { LinkCodes } from './link-codes.js';

describe('LinkCodes', () => {
  it('8자리 · 헷갈리는 글자 없음 · 한 번만 · 5분 · 대소문자·하이픈 무시', () => {
    const links = new LinkCodes();
    const now = 1_000_000;
    const { code, expiresAt } = links.issue('u1', 0, now);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(expiresAt.getTime()).toBe(now + 5 * 60_000);
    const typed = `${code.slice(0, 4).toLowerCase()}-${code.slice(4)}`;
    expect(links.redeem(typed, now)).toMatchObject({ userId: 'u1', tokenVersion: 0 });
    expect(links.redeem(code, now)).toBeNull(); // 두 번째는 안 됨

    const late = links.issue('u1', 0, now).code;
    expect(links.redeem(late, now + 5 * 60_000)).toBeNull(); // 정확히 5분이면 지남
  });

  it('한 사람당 하나 — 새로 만들면 앞 코드는 무효', () => {
    const links = new LinkCodes();
    const a = links.issue('u1', 0).code;
    const b = links.issue('u1', 0).code;
    expect(links.redeem(a)).toBeNull();
    expect(links.redeem(b)).not.toBeNull();
  });
});
