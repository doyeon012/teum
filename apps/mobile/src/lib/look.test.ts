/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { forcedScheme, lookPalette, lookScale } from './look.ts';

const light = {
  bg: '#F4F4F2',
  surface: '#FFFFFF',
  ink: '#111111',
  inkSub: '#767676',
  line: '#E6E6E3',
  soft: '#F0F0EE',
  track: '#E3E3E0',
  cardBorder: 'transparent',
  accent: '#111111',
  onAccent: '#FFFFFF',
};

describe('화면 스타일(#156)', () => {
  it('정석은 그대로', () => assert.deepEqual(lookPalette(light, 'std', 'light'), light));
  it('또렷은 카드 테두리가 글자색', () => assert.equal(lookPalette(light, 'bold', 'light').cardBorder, '#111111'));
  it('미니멀은 바탕 = 카드, 테두리 = 선', () => {
    const p = lookPalette(light, 'mini', 'light');
    assert.equal(p.bg, p.surface);
    assert.equal(p.cardBorder, light.line);
  });
  it('종이는 늘 라이트 · 밤은 늘 다크', () => {
    assert.equal(forcedScheme('paper'), 'light');
    assert.equal(forcedScheme('night'), 'dark');
    assert.equal(forcedScheme('std'), null);
  });
  it('배수: 글자 · 모서리 · 간격, 말랑은 보통 모서리를 둥글게', () => {
    assert.equal(lookScale('std', 2, 1, 1).font, 1.1);
    assert.equal(lookScale('std', 1, 0, 1).radiusCard, 6);
    assert.equal(lookScale('soft', 1, 1, 1).radiusCard, 22);
    assert.equal(lookScale('std', 1, 1, 0).pad, 10);
    assert.equal(lookScale('bold', 1, 1, 1).border, 1.5);
    assert.equal(lookScale('std', 1, 1, 2).gap, 16);
  });
});
