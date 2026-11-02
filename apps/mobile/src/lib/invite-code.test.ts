/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseInviteCode } from './invite-code.ts';

describe('초대 코드', () => {
  it('base32 10자만, 소문자·앞뒤 공백은 받아 대문자로', () => {
    assert.equal(parseInviteCode('ABCDEFGH23'), 'ABCDEFGH23');
    assert.equal(parseInviteCode(' abcdefgh23 '), 'ABCDEFGH23');
  });
  it('길이·글자(0·1·8·9)가 틀리거나 문자열이 아니면 null', () => {
    assert.equal(parseInviteCode('ABCDEFGH2'), null);
    assert.equal(parseInviteCode('ABCDEFGH10'), null);
    assert.equal(parseInviteCode(['ABCDEFGH23']), null);
    assert.equal(parseInviteCode(undefined), null);
  });
});
