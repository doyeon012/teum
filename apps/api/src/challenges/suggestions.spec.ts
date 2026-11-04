import { describe, expect, it } from 'vitest';
import { suggest } from './suggestions.js';

const base = {
  types: ['worker'],
  existingNames: [],
  dismissed: new Set<string>(),
  gapMinutes: 1800,
  usedMinutes: 300,
  weekStart: '2026-11-02',
};

describe('앱 제안 1개', () => {
  it('유형 후보 중 하나, 시간 목표는 남은 틈의 10%를 30분 단위로', () => {
    const s = suggest(base)!;
    expect(s).not.toBeNull();
    if (s.measure === 'time' && !s.isHabit) expect(s.target).toBe(150); // (1800−300)×0.1 = 150
  });

  it('같은 주엔 같은 제안(새로고침해도 안 바뀜), 이미 있는 이름·거절한 것은 빼고 다음 후보', () => {
    const a = suggest(base)!;
    expect(suggest(base)!.key).toBe(a.key);
    const b = suggest({ ...base, existingNames: [a.name] })!;
    expect(b.key).not.toBe(a.key);
    const d = suggest({ ...base, dismissed: new Set([`suggest:${a.key}`]) })!;
    expect(d.key).not.toBe(a.key);
  });

  it('남은 틈이 1시간 안 되면 시간 챌린지는 안 냄, 다 있거나 다 거절하면 null', () => {
    const tight = suggest({ ...base, gapMinutes: 330, usedMinutes: 300 });
    expect(tight === null || tight.measure !== 'time' || tight.isHabit).toBe(true);
    const all = ['이력서', '독서', '운동', 'AI 동향', '산책'];
    expect(suggest({ ...base, existingNames: all })).toBeNull();
  });

  it('유형 없음이면 공통 후보, 달 챌린지(포트폴리오)는 주 목표의 4배', () => {
    expect(suggest({ ...base, types: null })).not.toBeNull();
    let seen = false;
    for (const w of ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']) {
      const s = suggest({ ...base, types: ['freelancer'], weekStart: w });
      if (s?.key === 'portfolio') {
        seen = true;
        expect(s).toMatchObject({ period: 'month', target: 600 }); // 150 × 4
      }
    }
    expect(seen).toBe(true);
  });
});
