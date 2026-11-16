/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { errorText } from './error-text.ts';

const apiErr = (status: number) => Object.assign(new Error('서버 메시지'), { status, code: 'X' });

describe('errorText — 불러오기 실패 원인별 문구(#145)', () => {
  it('5xx 는 서버 탓 · 다시 시도', () => {
    const t = errorText(apiErr(503));
    assert.equal(t.title, '서버 응답 없음');
    assert.equal(t.retry, true);
  });
  it('403 · 404 는 다시 해도 같아서 다시 시도 버튼 없음', () => {
    assert.equal(errorText(apiErr(403)).retry, false);
    assert.equal(errorText(apiErr(404)).retry, false);
  });
  it('fetch 실패(TypeError) 는 인터넷 — 기록은 모아 둔다고 말함', () => {
    const t = errorText(new TypeError('Failed to fetch'));
    assert.equal(t.title, '오프라인');
    assert.match(t.body, /기록/);
  });
  it('서버 메시지를 그대로 내지 않음', () => {
    assert.notEqual(errorText(apiErr(400)).body, '서버 메시지');
    assert.equal(errorText(new Error('뭔가')).title, '불러오기 실패');
  });
});
