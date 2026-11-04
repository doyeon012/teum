import { describe, expect, it } from 'vitest';
import { safeUrl } from './logger.js';

describe('safeUrl — 로그 URL 에서 비밀 가리기(#90)', () => {
  it('쿼리는 이름만 남김 — 푸시 토큰·관리자 검색어', () => {
    expect(safeUrl('/v1/push-subscriptions?token=ExponentPushToken[abc]')).toBe('/v1/push-subscriptions?token=_');
    expect(safeUrl('/v1/admin/users?q=a@b.com&cursor=x')).toBe('/v1/admin/users?q=_&cursor=_');
  });

  it('그룹 초대·대결 초대 코드는 가림', () => {
    expect(safeUrl('/v1/invites/AbCd1234/accept')).toBe('/v1/invites/[code]/accept');
    expect(safeUrl('/v1/invites/AbCd1234?c=xyz')).toBe('/v1/invites/[code]?c=_');
    expect(safeUrl('/v1/battles/invite/ABCDEFGHJKLM')).toBe('/v1/battles/invite/[code]');
  });

  it('다른 경로는 그대로', () => {
    expect(safeUrl('/v1/weeks/2026-11-02/review')).toBe('/v1/weeks/2026-11-02/review');
  });
});
