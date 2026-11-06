import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { addDays, kstWeekStart } from './../src/common/kst.js';
import { setupApp } from './../src/setup.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };
const kst = (date: string, hhmm: string) => `${date}T${hhmm}:00+09:00`;

// 팀 점수 + 주 결과(#43) — 끝 기준: 인원이 다른 두 팀의 점수가 평균 달성률로 계산된다.
// 확정은 3주 전 대결로(오늘이 언제든 마감이 지남). 지난 기간 데이터는 API 로 못 만들어 SQL 로 깐다.
describe('팀 대결 점수 · 확정 · 다음 주 이어짐', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const t: Record<string, string> = {};
  const id: Record<string, string> = {};
  const cur = kstWeekStart(new Date());
  const W = addDays(cur, -21);
  const finalize = () =>
    http().post('/v1/internal/periods/finalize').set('X-Cron-Secret', 'e2e-cron-secret').expect(200);
  const uid = async (sub: string) =>
    ((await db.query('SELECT id FROM users WHERE google_sub = $1', [sub])) as { id: string }[])[0].id;
  const memberOf = async (challengeId: string, sub: string) =>
    (
      (await db.query(
        'SELECT cm.id FROM challenge_members cm JOIN users u ON u.id = cm.user_id WHERE cm.challenge_id = $1 AND u.google_sub = $2',
        [challengeId, sub],
      )) as { id: string }[]
    )[0].id;
  const period = async (challengeId: string, sub: string, start: string, target: number) =>
    db.query(
      'INSERT INTO member_periods (member_id, period_start, period_end, target) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING',
      [await memberOf(challengeId, sub), start, addDays(start, 6), target],
    );
  const rec = async (challengeId: string, sub: string, start: string, minutes: number) => {
    const s = kst(addDays(start, 2), '20:00');
    const e = new Date(Date.parse(s) + minutes * 60_000).toISOString();
    await db.query(
      `INSERT INTO records (user_id, member_id, client_event_id, started_at, ended_at, qty, source, created_at) VALUES ($1, $2, $3, $4, $5, 1, 'tap', $5)`,
      [await uid(sub), await memberOf(challengeId, sub), randomUUID(), s, e],
    );
  };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useClass(FakeGoogle)
      .compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get<DataSource>(getDataSourceToken());
    await db.query('TRUNCATE users, cron_runs CASCADE');
    for (const s of ['a1', 'a2', 'a3', 'b1', 'b2']) {
      t[s] = (
        await http()
          .post('/v1/auth/google')
          .send({ idToken: `google:sc-${s}` })
          .expect(200)
      ).body.token as string;
      await http()
        .post('/v1/timetables')
        .set(auth(t[s]))
        .send({ blocks: [SLEEP] })
        .expect(201);
    }
    await db.query(
      `UPDATE users SET nickname = CASE google_sub WHEN 'sc-a1' THEN '도연' WHEN 'sc-a2' THEN '민수' WHEN 'sc-a3' THEN '하은' WHEN 'sc-b1' THEN '지은' ELSE '수아' END`,
    );
    const team = async (owner: string, others: string[], name: string, ch: string) => {
      const g = (await http().post('/v1/groups').set(auth(t[owner])).send({ name }).expect(201)).body;
      for (const o of others)
        await http().post(`/v1/invites/${g.inviteCode}/accept`).set(auth(t[o])).send({}).expect(200);
      const c = (
        await http()
          .post('/v1/challenges')
          .set(auth(t[owner]))
          .send({ name: ch, measure: 'time', period: 'week', repeats: true, target: 60, scope: 'group', groupId: g.id })
          .expect(201)
      ).body.challenge.id;
      for (const o of others)
        await http().post(`/v1/challenges/${c}/members`).set(auth(t[o])).send({ target: 60 }).expect(201);
      return { g: g.id as string, c: c as string };
    };
    const A = await team('a1', ['a2', 'a3'], '이직 준비 팀', '이력서');
    const B = await team('b1', ['b2'], '토익 팀', '영어');
    Object.assign(id, { ga: A.g, ca: A.c, gb: B.g, cb: B.c });
    // 3주 전: A — 도연 60/120(50%) · 민수 60/60(100%) · 하은 쉼 → 75%. B — 지은 48/60(80%) · 수아 목표 없음 → 80%
    await period(A.c, 'sc-a1', addDays(W, -7), 60); // 첫 주가 아니게(첫 주 회고는 팀 결과를 숨김 — API.md 회고)
    await period(B.c, 'sc-b2', addDays(W, -7), 60);
    await period(A.c, 'sc-a1', W, 120);
    await period(A.c, 'sc-a2', W, 60);
    await period(A.c, 'sc-a3', W, 60);
    await period(B.c, 'sc-b1', W, 60);
    await period(B.c, 'sc-b2', W, 0);
    await rec(A.c, 'sc-a1', W, 60);
    await rec(A.c, 'sc-a2', W, 60);
    await rec(B.c, 'sc-b1', W, 48);
    const tt = (
      (await db.query('SELECT id FROM timetables WHERE user_id = $1', [await uid('sc-a3')])) as { id: string }[]
    )[0].id;
    await db.query(
      'INSERT INTO user_weeks (user_id, week_start, timetable_id, gap_minutes, is_rest) VALUES ($1, $2, $3, 600, true)',
      [await uid('sc-a3'), W, tt],
    );
    id.battle = (
      (await db.query(
        `INSERT INTO battles (group_a, group_b, week_start, mode, status) VALUES ($1, $2, $3, 'avg', 'accepted') RETURNING id`,
        [A.g, B.g, W],
      )) as { id: string }[]
    )[0].id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('확정 크론: 팀원 평균 달성률(쉬는 사람·목표 없는 사람 빠짐)로 점수 → 끝남 → 같은 조합으로 다음 주 줄', async () => {
    await finalize();
    const [b] = (await db.query('SELECT score_a, score_b, status, finalized_at FROM battles WHERE id = $1', [
      id.battle,
    ])) as { score_a: string; score_b: string; status: string; finalized_at: Date | null }[];
    expect(b).toMatchObject({ score_a: '0.7500', score_b: '0.8000', status: 'done' });
    expect(b.finalized_at).toBeTruthy();
    const next = (await db.query(`SELECT count(*)::int AS n FROM battles WHERE group_a = $1 AND week_start = $2`, [
      id.ga,
      addDays(W, 7),
    ])) as [{ n: number }];
    expect(next[0].n).toBe(1);
    await finalize(); // 두 번 불려도 같은 결과 — 다음 주 줄은 한 번만
    const again = (await db.query(`SELECT count(*)::int AS n FROM battles WHERE group_a = $1 AND week_start = $2`, [
      id.ga,
      addDays(W, 7),
    ])) as [{ n: number }];
    expect(again[0].n).toBe(1);
    const [{ s }] = (await db.query('SELECT score_a AS s FROM battles WHERE id = $1', [id.battle])) as [{ s: string }];
    expect(s).toBe('0.7500');
  });

  it('회고 팀 결과 — 진 팀에도 점수(같이 75% 채웠어요), 이긴 팀은 win', async () => {
    const ra = (await http().get(`/v1/weeks/${W}/review`).set(auth(t.a1)).expect(200)).body.battle;
    expect(ra).toMatchObject({
      opponentName: '토익 팀',
      myScore: 0.75,
      theirScore: 0.8,
      result: 'lose',
      finalized: true,
    });
    const rb = (await http().get(`/v1/weeks/${W}/review`).set(auth(t.b2)).expect(200)).body.battle;
    expect(rb).toMatchObject({ opponentName: '이직 준비 팀', myScore: 0.8, theirScore: 0.75, result: 'win' });
  });

  it('그만둔 대결은 다음 주 줄을 안 만든다', async () => {
    const W2 = addDays(cur, -28);
    const stopped = (
      (await db.query(
        `INSERT INTO battles (group_a, group_b, week_start, mode, status, stopped_at) VALUES ($1, $2, $3, 'avg', 'accepted', now()) RETURNING id`,
        [id.gb, id.ga, W2],
      )) as { id: string }[]
    )[0].id;
    await finalize();
    expect(
      ((await db.query('SELECT status FROM battles WHERE id = $1', [stopped])) as [{ status: string }])[0].status,
    ).toBe('done');
    const [{ n }] = (await db.query('SELECT count(*)::int AS n FROM battles WHERE group_a = $1 AND week_start = $2', [
      id.gb,
      addDays(W2, 7),
    ])) as [{ n: number }];
    expect(n).toBe(0);
  });

  it('시작 전에 그만둔 대결은 점수 없이 닫힘 — 같은 주 새 대결과 두 번 안 셈(#124)', async () => {
    const W3 = addDays(cur, -35);
    const [{ id: voided }] = (await db.query(
      `INSERT INTO battles (group_a, group_b, week_start, mode, status, stopped_at)
       VALUES ($1, $2, $3, 'avg', 'accepted', ($3::date - 1)::timestamp AT TIME ZONE 'Asia/Seoul') RETURNING id`,
      [id.ga, id.gb, W3],
    )) as { id: string }[];
    await finalize();
    const [row] = (await db.query('SELECT status, score_a, finalized_at FROM battles WHERE id = $1', [voided])) as {
      status: string;
      score_a: string | null;
      finalized_at: Date | null;
    }[];
    expect(row.status).toBe('done');
    expect(row.score_a).toBeNull();
    expect(row.finalized_at).not.toBeNull();
    const [{ n }] = (await db.query('SELECT count(*)::int AS n FROM battles WHERE group_a = $1 AND week_start = $2', [
      id.ga,
      addDays(W3, 7),
    ])) as [{ n: number }];
    expect(n).toBe(0);
  });

  it('이번 주 대결은 집계 중 점수 + 우리 팀원 진행(이름순, 상대 팀원은 안 보임), 지난 결과', async () => {
    await db.query(`UPDATE battles SET stopped_at = now() WHERE status = 'accepted'`); // 크론이 만든 이어진 줄은 정리
    await db.query(`DELETE FROM battles WHERE status = 'accepted'`);
    await db.query(
      `INSERT INTO battles (group_a, group_b, week_start, mode, status) VALUES ($1, $2, $3, 'avg', 'accepted')`,
      [id.ga, id.gb, cur],
    );
    await period(id.ca, 'sc-a1', cur, 60);
    await period(id.ca, 'sc-a2', cur, 60);
    await period(id.cb, 'sc-b1', cur, 60);
    const monday = Date.parse(`${cur}T00:00:00+09:00`);
    const end = Math.max(monday + 31 * 60_000, Math.min(Date.now() - 60_000, monday + 6 * 86_400_000));
    await db.query(
      `INSERT INTO records (user_id, member_id, client_event_id, started_at, ended_at, qty, source, created_at) VALUES ($1, $2, $3, $4, $5, 1, 'tap', $5)`,
      [await uid('sc-a1'), await memberOf(id.ca, 'sc-a1'), randomUUID(), new Date(end - 30 * 60_000), new Date(end)],
    );
    const b = (await http().get(`/v1/groups/${id.ga}/battle`).set(auth(t.a2)).expect(200)).body.battle;
    expect(b.live.myScore).toBeCloseTo(0.5 / 3, 4); // 도연 30/60 · 민수 0/60 · 하은 0/60(참여할 때 이번 주 목표 60)
    expect(b.live.theirScore).toBe(0);
    expect(b.live.members.map((m: { nickname: string; rate: number }) => [m.nickname, m.rate])).toEqual([
      ['도연', 0.5],
      ['민수', 0],
      ['하은', 0],
    ]);
    expect(JSON.stringify(b)).not.toContain('지은'); // 상대 팀원 이름 없음
    expect(b.lastResult).toMatchObject({ finalized: true, opponentName: '토익 팀' }); // 가장 최근 확정 — 크론이 이어 만든 뒤 주(기간 목표 없음 → 비김)일 수 있음
  });

  it('나갔다 챌린지 없이 다시 들어온 팀원의 옛 기간은 점수에서 빠짐 — 그룹 진행률과 같게(#124)', async () => {
    // 민수: 그룹은 다시 들어왔지만 챌린지 참여는 끊긴 채(challenge_members.left_at) — 이번 주 기간 행(0/60)은 남아 있음
    await db.query('UPDATE challenge_members SET left_at = now() WHERE id = $1', [await memberOf(id.ca, 'sc-a2')]);
    const b = (await http().get(`/v1/groups/${id.ga}/battle`).set(auth(t.a1)).expect(200)).body.battle;
    expect(b.live.members.map((m: { nickname: string; state: string }) => [m.nickname, m.state])).toEqual([
      ['도연', 'ok'],
      ['민수', 'noTarget'],
      ['하은', 'ok'],
    ]);
    expect(b.live.myScore).toBeCloseTo(0.5 / 2, 4); // 도연 50% · 하은 0% — 민수의 0% 가 섞이지 않음
    await db.query('UPDATE challenge_members SET left_at = NULL WHERE id = $1', [await memberOf(id.ca, 'sc-a2')]);
  });

  it('월 시즌 팀 순위(#44) — 이번 달 확정 대결로 승패, 우리 그룹 + 맞붙은 그룹, 승 → 패 적은 순', async () => {
    await db.query(`DELETE FROM battles`);
    const C = (await http().post('/v1/groups').set(auth(t.b2)).send({ name: '새벽반' }).expect(201)).body.id as string;
    // 이번 주(목요일이 이번 달) 확정 결과 4개 — 같은 주라 유니크를 피하려 그만둔 줄로(순위 계산엔 상관없음)
    const game = (a: string, b: string, sa: number, sb: number) =>
      db.query(
        `INSERT INTO battles (group_a, group_b, week_start, mode, status, score_a, score_b, finalized_at, stopped_at) VALUES ($1, $2, $3, 'avg', 'done', $4, $5, now(), now())`,
        [a, b, cur, sa, sb],
      );
    await game(id.ga, id.gb, 0.82, 0.76); // A 승
    await game(id.gb, id.ga, 0.9, 0.7); // B 승
    await game(id.ga, id.gb, 0.8, 0.6); // A 승
    await game(C, id.gb, 0.5, 0.55); // B 승 (A 와는 안 붙음)
    await db.query(
      `INSERT INTO battles (group_a, group_b, week_start, mode, status, score_a, score_b, finalized_at, stopped_at) VALUES ($1, $2, $3, 'avg', 'done', 0.9, 0.1, now(), now())`,
      [id.ga, id.gb, addDays(cur, -63)],
    ); // 지난달 — 안 셈
    const s = (await http().get(`/v1/groups/${id.ga}/battle`).set(auth(t.a1)).expect(200)).body.season;
    expect(
      s.teams.map((x: { name: string; wins: number; losses: number; rank: number; isMine: boolean }) => [
        x.rank,
        x.name,
        x.wins,
        x.losses,
        x.isMine,
      ]),
    ).toEqual([
      [1, '이직 준비 팀', 2, 1, true], // A: B 상대 2승 1패
      [2, '토익 팀', 2, 2, false], // B: A 상대 1승 2패 + C 상대 1승 — 승이 같아 패 적은 A 가 위
    ]);
    expect(s.teams.some((x: { name: string }) => x.name === '새벽반')).toBe(false); // A 와 안 붙은 팀은 A 순위표에 없음
    const sb = (await http().get(`/v1/groups/${id.gb}/battle`).set(auth(t.b1)).expect(200)).body.season;
    expect(sb.teams.map((x: { name: string }) => x.name)).toContain('새벽반');
  });
});
