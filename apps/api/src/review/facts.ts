// 연속 계산에 드는 사실 세 가지를 한 번에 읽는다(회고·확정 크론 공용). 집계 모듈의 읽기 전용 SQL(코드설계 2장).
// - 기록 있는 주: 끝난 시각의 KST 주, 마감까지 올라온 것만(마감 뒤 기록이 지난 연속을 바꾸지 않게)
// - 쉬어간 주(is_rest, ④에서 켬) · 확정된 주의 저장 연속
type Executor = { query(sql: string, params?: unknown[]): Promise<unknown> };

export type WeekFacts = { weeksWithRecords: Set<string>; restWeeks: Set<string>; stored: Map<string, number> };

export async function weekFacts(db: Executor, userId: string, weekStart: string, deadline: Date): Promise<WeekFacts> {
  const weeks = (await db.query(
    `SELECT DISTINCT to_char(date_trunc('week', ended_at AT TIME ZONE 'Asia/Seoul'), 'YYYY-MM-DD') AS w
       FROM records WHERE user_id = $1 AND deleted_at IS NULL AND ended_at IS NOT NULL
        AND COALESCE(changed_at, created_at) <= $2 AND ended_at < ($3::date + 7)::timestamp AT TIME ZONE 'Asia/Seoul'`,
    [userId, deadline, weekStart],
  )) as { w: string }[];
  const rows = (await db.query(
    `SELECT week_start::text AS w, is_rest, streak, finalized_at FROM user_weeks WHERE user_id = $1 AND week_start <= $2::date`,
    [userId, weekStart],
  )) as { w: string; is_rest: boolean; streak: number | null; finalized_at: Date | null }[];
  return {
    weeksWithRecords: new Set(weeks.map((x) => x.w)),
    restWeeks: new Set(rows.filter((r) => r.is_rest).map((r) => r.w)),
    stored: new Map(rows.filter((r) => r.finalized_at && r.streak !== null && r.w < weekStart).map((r) => [r.w, r.streak as number])),
  };
}
