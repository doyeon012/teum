import { TeumNamingStrategy, snake } from './naming-strategy.js';

// ERD.md "이름 규칙"을 고정하는 테스트. 규칙을 바꾸면 문서부터.
describe('TeumNamingStrategy', () => {
  const n = new TeumNamingStrategy();

  it('snake_case', () => {
    expect(snake('endedAt')).toBe('ended_at');
    expect(snake('clientEventId')).toBe('client_event_id');
    expect(snake('ChallengeMember')).toBe('challenge_member');
    expect(snake('userID')).toBe('user_id');
  });

  it('칼럼·조인 칼럼', () => {
    expect(n.columnName('startedAt', undefined, [])).toBe('started_at');
    expect(n.columnName('x', 'custom', [])).toBe('custom');
    expect(n.joinColumnName('member', 'id')).toBe('member_id');
  });

  it('제약·인덱스 이름', () => {
    expect(n.primaryKeyName('records')).toBe('pk_records');
    expect(n.foreignKeyName('records', ['memberId', 'userId'])).toBe('fk_records_member_id_user_id');
    expect(n.uniqueConstraintName('records', ['userId', 'clientEventId'])).toBe('uq_records_user_id_client_event_id');
    expect(n.indexName('records', ['memberId', 'startedAt'])).toBe('idx_records_member_id_started_at');
    expect(n.indexName('public.records', ['memberId'])).toBe('idx_records_member_id');
    expect(n.checkConstraintName('records', 'qty >= 1')).toMatch(/^ck_records_[0-9a-f]{8}$/);
  });

  it('같은 칼럼에 조건만 다른 부분 인덱스는 이름이 겹치지 않는다', () => {
    const a = n.indexName('cheers', ['fromUser'], 'to_member IS NULL');
    const b = n.indexName('cheers', ['fromUser'], 'to_member IS NOT NULL');
    expect(a).not.toBe(b);
    expect(a.startsWith('idx_cheers_from_user_')).toBe(true);
  });

  it('63자를 넘으면 잘라서 해시를 붙인다', () => {
    const name = n.foreignKeyName('a_very_long_table_name_for_testing', [
      'someVeryLongColumnName',
      'anotherLongColumnName',
    ]);
    expect(name.length).toBeLessThanOrEqual(63);
    expect(name).toMatch(/_[0-9a-f]{8}$/);
  });
});
