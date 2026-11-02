// 16 이번 주 타임라인(#36) — 보기 화면. 틈 구간(서버 weeks/gap.ts)과 기록(서버 GET /records)을 요일×시간 칸에 놓기만 한다.
// 계산은 서버, 여기선 자르고 놓기(자정 넘는 기록은 두 날 칸으로).
const DAY_MS = 86_400_000;
const KST = 9 * 3_600_000;

export type Seg = { day: number; start: number; end: number }; // day 0=월, 분은 그날 0시부터
export type RecSeg<R> = Seg & { rec: R; cont: boolean }; // cont = 앞날에서 이어진 조각

// 기록 하나 → 이번 주 요일 칸 조각들. 주 밖은 버림, 0분 기록은 2분짜리로 보이게(누를 수 있게)
export function recordSegs<R extends { startedAt: string; endedAt: string }>(recs: R[], weekStart: string): RecSeg<R>[] {
  const w0 = Date.parse(`${weekStart}T00:00:00+09:00`);
  const out: RecSeg<R>[] = [];
  for (const rec of recs) {
    let s = Math.max(Date.parse(rec.startedAt), w0);
    const e = Math.min(Math.max(Date.parse(rec.endedAt), Date.parse(rec.startedAt) + 2 * 60_000), w0 + 7 * DAY_MS);
    let cont = Date.parse(rec.startedAt) < w0;
    while (s < e) {
      const day = Math.floor((s - w0) / DAY_MS);
      const dayEnd = w0 + (day + 1) * DAY_MS;
      const segEnd = Math.min(e, dayEnd);
      out.push({ day, start: Math.round((s - w0 - day * DAY_MS) / 60_000), end: Math.round((segEnd - w0 - day * DAY_MS) / 60_000), rec, cont });
      s = segEnd;
      cont = true;
    }
  }
  return out;
}

// 보여 줄 시간 범위(시 단위): 틈·기록이 있는 가장 이른 시각 ~ 가장 늦은 시각, 최소 6~24시
export function hourRange(segs: Seg[]): { from: number; to: number } {
  if (!segs.length) return { from: 6, to: 24 };
  const from = Math.min(6, ...segs.map((s) => Math.floor(s.start / 60)));
  const to = Math.max(24, ...segs.map((s) => Math.ceil(s.end / 60)));
  return { from, to: Math.min(24, to) };
}

// 오늘 요일 칸(0=월) — 서버 시각 기준. 이번 주 밖이면 -1
export function todayCol(weekStart: string, localNow: number, offsetMs: number): number {
  const d = Math.floor((localNow + offsetMs - Date.parse(`${weekStart}T00:00:00+09:00`)) / DAY_MS);
  return d >= 0 && d < 7 ? d : -1;
}

export const kstHour = (ms: number) => new Date(ms + KST).getUTCHours();
