import { describe, expect, it } from 'vitest';
import { computeGap, type GapBlock } from './gap.js';

// 틈 계산 이슈의 끝 기준: 직장인 · 교대근무 · 학생 예시 + 경계(자정·겹침·식사 설정·출퇴근).
const h = (t: string) => {
  const [hh, mm] = t.split(':').map(Number);
  return hh * 60 + mm;
};
const ALL = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [0, 1, 2, 3, 4];
const block = (days: number[], start: string, end: string, kind: GapBlock['kind'], label: string): GapBlock[] =>
  days.map((weekday) => {
    const s = h(start);
    const e = h(end);
    return { weekday, startMin: s, endMin: e > s ? e : e + 1440, kind, label };
  });
// 3번 화면 기본 생활과 같은 모양
const basic = (sleep: string, wake: string, meals: [string, string, string][]): GapBlock[] => [
  ...block(ALL, sleep, wake, 'sleep', '잠'),
  ...block(
    ALL,
    wake,
    `${String(Math.floor((h(wake) + 30) / 60)).padStart(2, '0')}:${String((h(wake) + 30) % 60).padStart(2, '0')}`,
    'fixed',
    '준비',
  ),
  ...meals.flatMap(([label, s, e]) => block(ALL, s, e, 'meal', label)),
];
const MEALS: [string, string, string][] = [
  ['아침', '07:30', '08:00'],
  ['점심', '12:00', '12:30'],
  ['저녁', '19:30', '20:00'],
];

describe('computeGap', () => {
  it('직장인(도연): 평일 근무 09–18, 쉬기 평일 22시·일 18시부터, 토 리더모임·데이트, 일 교회', () => {
    const r = computeGap(
      [
        ...basic('23:30', '07:00', MEALS),
        ...block(WEEKDAYS, '22:00', '23:30', 'rest', '쉬기'),
        ...block([6], '18:00', '23:30', 'rest', '쉬기'),
        ...block(WEEKDAYS, '09:00', '18:00', 'fixed', '근무'),
        ...block([5], '09:00', '12:00', 'fixed', '리더모임'),
        ...block([5], '13:00', '21:00', 'fixed', '데이트'),
        ...block([6], '10:30', '16:00', 'fixed', '교회'),
      ],
      false,
    );
    expect(r.awakeMinutes).toBe(h('115:30'));
    // 평일 4h30m(08–09 · 18–19:30 · 20–22) ×5 + 토 4h(08–09 · 12:30–13 · 21–23:30) + 일 4h30m(08–10:30 · 16–18)
    expect(r.days).toEqual([270, 270, 270, 270, 270, 240, 270]);
    expect(r.gapMinutes).toBe(h('31:00'));
    expect(r.fixedMinutes).toBe(r.awakeMinutes - r.gapMinutes);
    expect(r.bundles.evening).toBe((90 + 120) * 5);
    expect(r.bundles.weekend).toBe(240 + 270);
    expect(r.bundles.other).toBe(60 * 5);
  });

  it('출퇴근 블록은 틈으로 세고 묶음만 출퇴근', () => {
    const base = [...basic('23:30', '07:00', MEALS), ...block(WEEKDAYS, '09:00', '18:00', 'fixed', '근무')];
    const without = computeGap(base, false);
    const withCommute = computeGap(
      [
        ...base,
        ...block(WEEKDAYS, '08:00', '09:00', 'commute', '출퇴근'),
        ...block(WEEKDAYS, '18:00', '19:30', 'commute', '출퇴근'),
      ],
      false,
    );
    expect(withCommute.gapMinutes).toBe(without.gapMinutes);
    expect(withCommute.bundles.commute).toBe(150 * 5);
    expect(withCommute.pieces.filter((p) => p.weekday === 0)).toEqual([
      { weekday: 0, startMin: h('08:00'), endMin: h('09:00'), bundle: 'commute' },
      { weekday: 0, startMin: h('18:00'), endMin: h('19:30'), bundle: 'commute' },
      { weekday: 0, startMin: h('20:00'), endMin: h('23:30'), bundle: 'evening' },
    ]);
  });

  it('교대근무: 야간 근무가 자정을 넘고, 일요일 밤 근무는 월요일 새벽으로 감긴다', () => {
    // 월·화 주간 08–20, 토·일 야간 20–08(다음 날), 잠은 근무 없는 날 기준 01:00–09:00
    const r = computeGap(
      [
        ...block(ALL, '01:00', '09:00', 'sleep', '잠'),
        ...block([0, 1], '08:00', '20:00', 'fixed', '주간'),
        ...block([5, 6], '20:00', '08:00', 'fixed', '야간'),
      ],
      false,
    );
    // 월: 00–01 은 일요일 야간에 덮임, 20–24 틈 4h / 화: 00–01 1h + 20–24 4h
    expect(r.days[0]).toBe(240);
    expect(r.days[1]).toBe(300);
    // 수·목·금: 00–01 + 09–24 = 16h
    expect(r.days.slice(2, 5)).toEqual([960, 960, 960]);
    // 토: 00–01 은 금요일 밤이라 틈(1h), 09–20 11h / 일: 00–01 은 토 야간, 09–20 11h
    expect(r.days[5]).toBe(60 + 660);
    expect(r.days[6]).toBe(660);
    // 겹친 시간(잠 ∩ 근무)은 한 번만 뺀다
    expect(r.gapMinutes).toBe(r.days.reduce((a, b) => a + b, 0));
  });

  it('학생: 공강은 그 밖, 17시부터 저녁', () => {
    const r = computeGap(
      [
        ...basic(
          '01:00',
          '08:00',
          MEALS.map(([l, s, e]) => (l === '아침' ? [l, '08:30', '09:00'] : [l, s, e])),
        ),
        ...block([0, 2], '09:00', '10:30', 'fixed', '수업'),
        ...block([0, 2], '13:30', '15:00', 'fixed', '수업'),
        ...block([1, 3], '10:00', '12:00', 'fixed', '수업'),
      ],
      false,
    );
    const mon = r.pieces.filter((p) => p.weekday === 0);
    expect(mon).toEqual([
      { weekday: 0, startMin: h('00:00'), endMin: h('01:00'), bundle: 'other' },
      { weekday: 0, startMin: h('10:30'), endMin: h('12:00'), bundle: 'other' },
      { weekday: 0, startMin: h('12:30'), endMin: h('13:30'), bundle: 'other' },
      { weekday: 0, startMin: h('15:00'), endMin: h('17:00'), bundle: 'other' },
      { weekday: 0, startMin: h('17:00'), endMin: h('19:30'), bundle: 'evening' },
      { weekday: 0, startMin: h('20:00'), endMin: h('24:00'), bundle: 'evening' },
    ]);
  });

  it('쉬기는 틈에서 빠지고, 고정과 겹치면 한 번만', () => {
    const base = [...block(ALL, '00:00', '08:00', 'sleep', '잠')];
    const r = computeGap(
      [...base, ...block([0], '22:00', '24:00', 'rest', '쉬기'), ...block([0], '21:00', '23:00', 'fixed', '일')],
      false,
    );
    expect(r.days[0]).toBe(16 * 60 - 180);
  });

  it('식사도 틈에 넣으면 식사 시간만큼 늘어난다', () => {
    const blocks = basic('23:30', '07:00', MEALS);
    expect(computeGap(blocks, true).gapMinutes - computeGap(blocks, false).gapMinutes).toBe(7 * (30 + 30 + 30));
  });

  it('겹치는 블록은 한 번만, 30분 미만 틈은 총량엔 들어가고 목록엔 없다', () => {
    const r = computeGap(
      [
        ...block(ALL, '00:00', '12:00', 'sleep', '잠'),
        ...block(ALL, '11:00', '23:50', 'fixed', '일'),
        ...block(ALL, '12:00', '13:00', 'fixed', '겹침'),
      ],
      false,
    );
    expect(r.gapMinutes).toBe(10 * 7);
    expect(r.pieces).toEqual([]);
    expect(r.fixedMinutes).toBe(r.awakeMinutes - r.gapMinutes);
  });

  it('빈 시간표 = 일주일 전부 틈', () => {
    const r = computeGap([], false);
    expect(r.gapMinutes).toBe(7 * 1440);
    expect(r.awakeMinutes).toBe(7 * 1440);
    expect(r.days).toEqual(Array(7).fill(1440));
  });

  it('이번 주만 다른 일정(#30): 바빠요는 빼고, 비어요는 더하되 잠은 그대로, 겹치면 한 번만', () => {
    const blocks = [...block(ALL, '23:00', '07:00', 'sleep', '잠'), ...block(WEEKDAYS, '09:00', '18:00', 'fixed', '근무')];
    const base = computeGap(blocks, false);
    // 목 야근 19–22 → 3시간 줄어듦
    const late = computeGap(blocks, false, [{ weekday: 3, startMin: h('19:00'), endMin: h('22:00'), removes: false }]);
    expect(base.gapMinutes - late.gapMinutes).toBe(180);
    expect(late.days[3]).toBe(base.days[3] - 180);
    // 수 휴가(하루 종일 비어요) → 근무 9시간만 늘어남, 잠(0–7, 23–24)은 그대로
    const off = computeGap(blocks, false, [{ weekday: 2, startMin: 0, endMin: 1440, removes: true }]);
    expect(off.gapMinutes - base.gapMinutes).toBe(540);
    expect(off.awakeMinutes).toBe(base.awakeMinutes);
    // 근무 시간과 겹치는 바빠요는 한 번만(더 안 줄어듦)
    const dup = computeGap(blocks, false, [{ weekday: 0, startMin: h('10:00'), endMin: h('12:00'), removes: false }]);
    expect(dup.gapMinutes).toBe(base.gapMinutes);
  });

  it('비어요는 고정 일정만 빼고 식사·쉬기는 그대로, 같은 날 바빠요는 남는다(리뷰 11-02)', () => {
    const blocks = [
      ...block(ALL, '23:00', '07:00', 'sleep', '잠'),
      ...block(WEEKDAYS, '09:00', '18:00', 'fixed', '근무'),
      ...block(ALL, '12:00', '13:00', 'meal', '점심'),
      ...block(ALL, '22:00', '23:00', 'rest', '쉬기'),
    ];
    const base = computeGap(blocks, false);
    const off = computeGap(blocks, false, [{ weekday: 2, startMin: 0, endMin: 1440, removes: true }]);
    expect(off.days[2] - base.days[2]).toBe(480); // 근무 9시간 중 점심 1시간은 식사로 남음
    const both = computeGap(blocks, false, [
      { weekday: 2, startMin: 0, endMin: 1440, removes: true },
      { weekday: 2, startMin: h('10:00'), endMin: h('18:00'), removes: false },
    ]);
    expect(both.days[2]).toBe(base.days[2] + 60); // 휴가 + 10–18 여행 → 근무가 빠진 09–10시만 틈, 여행은 남음
  });
});
