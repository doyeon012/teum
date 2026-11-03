// 목표 조정 시트(11번, #33) 표시용 — 조정안 자체는 서버(challenges/adjust.ts)가 만든다. 여기는 문구와 '남은 틈 여유' 더하기만.
import type { components } from '../api/schema';
import { minutesKo } from './time.ts';

export type Adjustment = components['schemas']['AdjustmentDto'];
export type AdjustItem = components['schemas']['AdjustItemDto'];

// 받침 있으면 '으로', 없거나 ㄹ 받침이면 '로' — '야근으로' · '여행으로' · '휴가로' · '병원으로'
export function withRo(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${word}(으)로`;
  const jong = code % 28;
  return `${word}${jong === 0 || jong === 8 ? '로' : '으로'}`;
}

export function headline(a: Pick<Adjustment, 'reason' | 'label' | 'moreLabels' | 'cutMinutes'>): string {
  if (a.reason === 'behind') return '남은 목표가 이번 주 남은 틈보다 많아요';
  const why = a.label ? withRo(a.moreLabels ? `${a.label} 등` : a.label) : '일정이 바뀌어';
  return `${why} 이번 주 틈이 ${minutesKo(a.cutMinutes)} 줄었어요`;
}

// 목표 한 칸 표기: 시간은 '2시간 30분', 횟수는 '3회'
export function amount(measure: AdjustItem['measure'], n: number): string {
  return measure === 'time' ? minutesKo(n) : `${n}회`;
}

// 남은 틈 여유 = 남은 틈 − (켠 것은 제안 목표로, 끈 것은 지금 목표로 남은 분). 음수면 모자람.
export function slackAfter(a: Pick<Adjustment, 'futureGapMinutes' | 'items'>, on: Set<string>): number {
  const need = a.items.reduce((s, x) => s + (on.has(x.challengeId) ? x.remainToMinutes : x.remainFromMinutes), 0);
  return a.futureGapMinutes - need;
}
