/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { agoKo, deviceKo, githubIssueUrl, kindLabel, statusKo } from './inquiries.ts';

describe('문의 표시', () => {
  it('상태: 답이 있으면 답변 완료(닫혀도), 답 없이 닫히면 확인', () => {
    assert.equal(statusKo({ status: 'open', answer: null }), '접수');
    assert.equal(statusKo({ status: 'answered', answer: '네' }), '답변 완료');
    assert.equal(statusKo({ status: 'closed', answer: '네' }), '답변 완료');
    assert.equal(statusKo({ status: 'closed', answer: null }), '확인');
    assert.equal(kindLabel('bug'), '오류');
  });

  it('지난 시간', () => {
    const now = new Date('2026-10-26T12:00:00Z');
    assert.equal(agoKo('2026-10-26T11:59:40Z', now), '방금');
    assert.equal(agoKo('2026-10-26T11:15:00Z', now), '45분 전');
    assert.equal(agoKo('2026-10-26T10:00:00Z', now), '2시간 전');
    assert.equal(agoKo('2026-10-23T12:00:00Z', now), '3일 전');
    assert.match(agoKo('2026-10-14T03:00:00Z', now), /^10\/14$/);
  });

  it('기기: X-Client + 브라우저 이름', () => {
    const iphone =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
    assert.equal(deviceKo('web/1.0.3', iphone), '웹 1.0.3 · iOS Safari');
    assert.equal(deviceKo('ios/1.2.0', null), 'iOS 앱 1.2.0');
    assert.equal(
      deviceKo(null, 'Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Safari/537.36'),
      '안드로이드 Chrome',
    );
    assert.equal(deviceKo(null, null), '기기 모름');
  });

  it('GitHub 이슈 주소: 첫 줄이 제목, 내용은 인용, 보낸 사람은 없음', () => {
    const url = new URL(githubIssueUrl({ body: '두 개 생겼어요\n폰과 PC', client: 'web/1.0.3', userAgent: null }));
    assert.equal(url.searchParams.get('title'), '두 개 생겼어요');
    assert.equal(url.searchParams.get('body'), '문의에서 옮김\n\n> 두 개 생겼어요\n> 폰과 PC\n\n기기: 웹 1.0.3');
    const long = githubIssueUrl({ body: '가'.repeat(2000) });
    assert.ok(long.length < 8000, `주소 ${long.length}자`);
    assert.match(new URL(long).searchParams.get('body')!, /…\(문의에서 이어짐\)/);
  });
});
