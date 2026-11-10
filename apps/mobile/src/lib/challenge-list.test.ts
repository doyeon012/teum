/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { arrange, categoryLabel, groupByCategory, mergeItems } from './challenge-list.ts';

const card = (id: string, name: string, cat: string | null = null, target: number | null = null) => ({
  id,
  name,
  measure: 'time',
  isHabit: false,
  categoryName: cat,
  myPeriod: target === null ? null : { target },
});

describe('챌린지 목록(#151)', () => {
  const items = mergeItems(
    [
      card('a', '운동', '운동', 60),
      card('b', '독서', '자기계발', 60),
      card('c', '영어', '커리어', 60),
      card('d', '명상'),
    ],
    [
      { id: 'a', progress: 60, target: 60 },
      { id: 'b', progress: 15, target: 60 },
      { id: 'c', progress: 45, target: 60 },
    ],
  );
  it('진행은 /today 값, 다 채우면 완료', () => {
    assert.deepEqual(
      items.map((x) => x.full),
      [true, false, false, false],
    );
    assert.equal(items[1].left, 45);
  });
  it('진행 중 · 많이 남은 순(목표 없는 건 뒤)', () => {
    assert.deepEqual(
      arrange(items, 'ing', '', 'left').map((x) => x.card.id),
      ['b', 'c', 'd'],
    );
  });
  it('이름순 · 검색', () => {
    assert.deepEqual(
      arrange(items, 'ing', '', 'name').map((x) => x.card.name),
      ['독서', '명상', '영어'],
    );
    assert.deepEqual(
      arrange(items, 'ing', '영', 'left').map((x) => x.card.id),
      ['c'],
    );
  });
  it('완료 칸', () =>
    assert.deepEqual(
      arrange(items, 'full', '', 'left').map((x) => x.card.id),
      ['a'],
    ));
  it('카테고리 묶음(없으면 기타, 처음 나온 순)', () => {
    assert.deepEqual(
      groupByCategory(arrange(items, 'ing', '', 'left')).map((g) => g.name),
      ['자기계발', '커리어', '기타'],
    );
  });
  it('카테고리 없는 그룹 챌린지는 기타 대신 그룹(#165)', () => {
    assert.equal(categoryLabel({ ...card('e', '독서'), groupName: '아현파' }), '그룹');
    assert.equal(categoryLabel({ ...card('f', '독서', '자기계발'), groupName: '아현파' }), '자기계발');
    assert.equal(categoryLabel(card('g', '명상')), '기타');
  });
});
