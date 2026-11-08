import { describe, expect, it } from 'vitest';
import { proposeAdjustment, remainMinutes, type AdjustContext, type AdjustInput } from './adjust.js';

const ch = (over: Partial<AdjustInput>): AdjustInput => ({
  challengeId: 'c',
  name: 'x',
  measure: 'time',
  isHabit: false,
  isGroup: false,
  target: 120,
  minSessionMinutes: null,
  progress: 0,
  ...over,
});
const ctx = (over: Partial<AdjustContext>): AdjustContext => ({
  gapMinutes: 1590,
  plainGapMinutes: 1590,
  lastGapAtAdjust: null,
  futureGapMinutes: 1200,
  weekday: 1,
  busyLabels: [],
  ...over,
});

describe('목표 조정 제안', () => {
  it('남은 분: 시간은 남은 만큼, 횟수+최소는 횟수×최소, 횟수만·습관은 0', () => {
    expect(remainMinutes('time', false, null, 180, 40)).toBe(140);
    expect(remainMinutes('count_min', false, 30, 5, 2)).toBe(90);
    expect(remainMinutes('count', false, null, 5, 0)).toBe(0);
    expect(remainMinutes('time', true, null, 0, 0)).toBe(0);
  });

  it('틈이 그대로고 화요일이면 안 묻는다', () => {
    expect(proposeAdjustment([ch({})], ctx({}))).toBeNull();
  });

  it('일요일엔 안 묻는다 — 회고가 맡음(11-08 #133)', () => {
    expect(proposeAdjustment([ch({ target: 600 })], ctx({ weekday: 6, futureGapMinutes: 60 }))).toBeNull();
    expect(proposeAdjustment([ch({ target: 600 })], ctx({ weekday: 5, futureGapMinutes: 60 }))).not.toBeNull();
  });

  it('줄이는 목표가 전부 남은 0분이면 안 묻는다 — "3시간 → 0분"만 늘어선 시트(11-08 #133)', () => {
    // 목요일, 남은 틈 4분 → 비율이 작아 10분 반올림이 0
    expect(
      proposeAdjustment([ch({ target: 180 }), ch({ challengeId: 'd', target: 60 })], ctx({ weekday: 4, futureGapMinutes: 4 })),
    ).toBeNull();
    // 하나라도 남는 목표가 있으면 묻는다
    const a = proposeAdjustment([ch({ target: 180 }), ch({ challengeId: 'd', target: 60 })], ctx({ weekday: 4, futureGapMinutes: 120 }));
    expect(a?.items.some((x) => x.remainToMinutes > 0)).toBe(true);
  });

  it('야근으로 틈이 줄면 남은 진행을 같은 비율로 — 10분 반올림, 횟수만은 그대로', () => {
    // 26h30m → 13h15m(절반)
    const a = proposeAdjustment(
      [
        ch({ challengeId: 'cv', name: '이력서', target: 120, progress: 30 }),
        ch({ challengeId: 'gym', name: '헬스', measure: 'count', target: 3 }),
        ch({ challengeId: 'run', name: '달리기', measure: 'count_min', target: 4, minSessionMinutes: 30, progress: 1 }),
      ],
      ctx({ gapMinutes: 795, busyLabels: ['야근', '야근', '여행'] }),
    );
    expect(a).toMatchObject({ reason: 'gap_cut', cutMinutes: 795, label: '야근', moreLabels: true });
    expect(a!.items.map((x) => [x.challengeId, x.from, x.to])).toEqual([
      ['cv', 120, 80], // 30 + round(90×0.5 /10)×10 = 30 + 50
      ['gym', 3, 3],
      ['run', 4, 3], // 1 + round(3×0.5)
    ]);
    expect(a!.items[0]).toMatchObject({ remainFromMinutes: 90, remainToMinutes: 50 });
  });

  it('이미 조정했으면 그때 틈보다 더 줄어야 다시 묻는다', () => {
    expect(proposeAdjustment([ch({})], ctx({ gapMinutes: 795, lastGapAtAdjust: 795 }))).toBeNull();
    expect(proposeAdjustment([ch({})], ctx({ gapMinutes: 600, lastGapAtAdjust: 795 }))?.cutMinutes).toBe(195);
  });

  it('목요일부터 남은 목표가 남은 틈보다 크면 남은 틈에 맞춘다(behind)', () => {
    const items = [ch({ challengeId: 'a', target: 600, progress: 0 }), ch({ challengeId: 'b', target: 300, progress: 100 })];
    expect(proposeAdjustment(items, ctx({ weekday: 2, futureGapMinutes: 400 }))).toBeNull(); // 수요일은 아직
    const b = proposeAdjustment(items, ctx({ weekday: 3, futureGapMinutes: 400 }));
    expect(b).toMatchObject({ reason: 'behind', cutMinutes: 0, label: null });
    // 남은 800분 → 400분(비율 0.5)
    expect(b!.items.map((x) => x.to)).toEqual([300, 200]);
    expect(b!.items.reduce((s, x) => s + x.remainToMinutes, 0)).toBeLessThanOrEqual(400);
  });

  it('다 채운 것뿐이거나 줄일 게 없으면 안 묻는다', () => {
    expect(proposeAdjustment([ch({ progress: 120 })], ctx({ gapMinutes: 500 }))).toBeNull();
    expect(proposeAdjustment([ch({ measure: 'count', target: 3 })], ctx({ gapMinutes: 500 }))).toBeNull();
    expect(proposeAdjustment([ch({ target: 10 })], ctx({ gapMinutes: 1500 }))).toBeNull(); // 10분 반올림이라 그대로 — 작은 목표가 0 이 되지 않게
  });
});
