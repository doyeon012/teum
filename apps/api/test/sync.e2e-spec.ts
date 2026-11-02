import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { GoogleVerifier, type GoogleProfile } from './../src/auth/google-verifier.js';
import { setupApp } from './../src/setup.js';

class FakeGoogle {
  async verify(idToken: string): Promise<GoogleProfile> {
    const m = /^google:(.+)$/.exec(idToken);
    if (!m) throw new Error('bad token');
    return { sub: m[1], email: `${m[1]}@example.com`, name: m[1] };
  }
}

const SLEEP = { weekday: 6, startMin: 1410, endMin: 1860, kind: 'sleep', label: '잠' };

// 오프라인 큐 올리기(#25, API 3-1) — 순서대로, 항목별 결과, 같은 ID 는 한 번만. 로그인은 파일당 10회 아래로.
describe('POST /v1/records/sync', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  let gina: string;
  const ids: Record<string, string> = {};
  const auth = () => ({ Authorization: `Bearer ${gina}` });
  const sync = (events: object[]) => http().post('/v1/records/sync').set(auth()).send({ events });
  const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  const count = async () =>
    ((await db.query(`SELECT count(*)::int AS n FROM records WHERE deleted_at IS NULL AND ended_at IS NOT NULL`)) as { n: number }[])[0]!.n;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier)
      .useClass(FakeGoogle)
      .compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    db = app.get<DataSource>(getDataSourceToken());
    await db.query('TRUNCATE users CASCADE');
    gina = (await http().post('/v1/auth/google').send({ idToken: 'google:gina' }).expect(200)).body.token as string;
    await http().post('/v1/timetables').set(auth()).send({ blocks: [SLEEP] }).expect(201);
    ids.read = (await http().post('/v1/challenges').set(auth()).send({ name: '독서', measure: 'time', period: 'week', repeats: true, target: 180 }).expect(201)).body.challenge.id as string;
  });

  afterAll(async () => {
    await app.close();
  });

  it('끝 기준: 오프라인에서 3개 → 올리면 3개, 같은 걸 다시 올려도 정확히 3개(duplicate)', async () => {
    const events = [30, 20, 10].map((m) => ({ op: 'create', clientEventId: randomUUID(), challengeId: ids.read, endedAt: ago(m), minutes: 5, source: 'plus' }));
    const first = await sync(events).expect(200);
    expect(first.body.results.map((r: { status: string }) => r.status)).toEqual(['created', 'created', 'created']);
    expect(first.body.results.map((r: { clientEventId: string }) => r.clientEventId)).toEqual(events.map((e) => e.clientEventId));
    // 끝 시각은 올린 때가 아니라 누른 때
    expect(new Date(first.body.results[0].record.endedAt).toISOString()).toBe(events[0]!.endedAt);
    const again = await sync(events).expect(200);
    expect(again.body.results.map((r: { status: string }) => r.status)).toEqual(['duplicate', 'duplicate', 'duplicate']);
    expect(await count()).toBe(3);
    ids.r1 = first.body.results[0].record.id;
    ids.rev1 = String(first.body.results[0].record.rev);
  });

  it('하나가 틀려도 나머지는 진행 — 미래 시각·형식 틀림은 그 항목만 rejected', async () => {
    const ok = { op: 'create', clientEventId: randomUUID(), challengeId: ids.read, endedAt: ago(5), minutes: 5 };
    const res = await sync([
      { op: 'create', clientEventId: randomUUID(), challengeId: ids.read, endedAt: new Date(Date.now() + 10 * 60_000).toISOString(), minutes: 5 },
      { op: 'create', clientEventId: randomUUID(), challengeId: 'not-a-uuid' },
      { op: 'teleport', clientEventId: randomUUID() },
      { op: 'create', clientEventId: 'nope', challengeId: ids.read },
      { op: 'create', clientEventId: randomUUID(), challengeId: ids.read, endedAt: ago(6), minutes: 5, oldField: 1 }, // 옛 앱 칸은 버리고 저장
      ok,
    ]).expect(200);
    const rs = res.body.results as { status: string; error?: { code: string } }[];
    expect(rs.map((r) => r.status)).toEqual(['rejected', 'rejected', 'rejected', 'rejected', 'created', 'created']);
    expect(rs[0]!.error!.code).toBe('FUTURE_TIME');
    expect(rs.slice(1, 4).map((r) => r.error!.code)).toEqual(['VALIDATION', 'VALIDATION', 'VALIDATION']);
    expect(await count()).toBe(5);
  });

  it('update: baseRev 맞으면 updated, 어긋나면 conflict + 서버 최신본', async () => {
    const up = await sync([{ op: 'update', clientEventId: randomUUID(), recordId: ids.r1, baseRev: Number(ids.rev1), minutes: 15 }]).expect(200);
    expect(up.body.results[0]).toMatchObject({ status: 'updated', record: { id: ids.r1, minutes: 15 } });
    const stale = await sync([{ op: 'update', clientEventId: randomUUID(), recordId: ids.r1, baseRev: Number(ids.rev1), minutes: 25 }]).expect(200);
    expect(stale.body.results[0]).toMatchObject({ status: 'conflict', record: { id: ids.r1, minutes: 15 } });
  });

  it('delete: 지우고, 다시 보내도 deleted(멱등)', async () => {
    const del = { op: 'delete', clientEventId: randomUUID(), recordId: ids.r1 };
    expect((await sync([del]).expect(200)).body.results[0].status).toBe('deleted');
    expect((await sync([del]).expect(200)).body.results[0].status).toBe('deleted');
    expect(await count()).toBe(4);
  });

  it('timer_stop: 누른 시각으로 끄고, 다시 보내면 duplicate. 타이머 시작은 sync 로 안 받음', async () => {
    const t = (await http().post('/v1/timer').set(auth()).send({ clientEventId: randomUUID(), challengeId: ids.read }).expect(201)).body.timer.id as string;
    await db.query(`UPDATE records SET started_at = now() - interval '40 minutes' WHERE id = $1`, [t]);
    const stop = { op: 'timer_stop', clientEventId: randomUUID(), recordId: t, endedAt: ago(10) };
    const a = await sync([stop]).expect(200);
    expect(a.body.results[0]).toMatchObject({ status: 'updated', record: { id: t, minutes: 30 } });
    expect((await sync([stop]).expect(200)).body.results[0].status).toBe('duplicate');
    expect((await sync([{ op: 'timer_start', clientEventId: randomUUID(), challengeId: ids.read }]).expect(200)).body.results[0].status).toBe('rejected');
  });

  it('create·timer_stop 은 누른 시각(endedAt)이 있어야 — 없으면 그 항목만 rejected', async () => {
    const res = await sync([
      { op: 'create', clientEventId: randomUUID(), challengeId: ids.read, minutes: 5 },
      { op: 'timer_stop', clientEventId: randomUUID(), recordId: randomUUID() },
    ]).expect(200);
    expect(res.body.results.map((r: { status: string; error: { code: string } }) => `${r.status}:${r.error.code}`)).toEqual(['rejected:VALIDATION', 'rejected:VALIDATION']);
  });

  it('켜진 타이머와 같은 clientEventId 로 create 해도 500 이 아니라 그 항목만 rejected', async () => {
    const cid = randomUUID();
    const t = (await http().post('/v1/timer').set(auth()).send({ clientEventId: cid, challengeId: ids.read }).expect(201)).body.timer.id as string;
    const res = await sync([{ op: 'create', clientEventId: cid, challengeId: ids.read, endedAt: ago(1), minutes: 5 }]).expect(200);
    expect(res.body.results[0]).toMatchObject({ status: 'rejected', error: { code: 'VALIDATION' } });
    await sync([{ op: 'delete', clientEventId: randomUUID(), recordId: t }]).expect(200);
  });

  it('서버 id 를 몰라도 폰이 만든 ID(targetClientEventId)로 고치고 지운다 — 응답을 못 받은 create(리뷰 11-02)', async () => {
    const cid = randomUUID();
    const made = await sync([{ op: 'create', clientEventId: cid, challengeId: ids.read, endedAt: ago(3), minutes: 5 }]).expect(200);
    const rev = made.body.results[0].record.rev as number;
    // 응답이 끊겼다고 치고: 같은 배치에 create 다시 + 그 기록 고치기
    const res = await sync([
      { op: 'create', clientEventId: cid, challengeId: ids.read, endedAt: ago(3), minutes: 5 },
      { op: 'update', clientEventId: randomUUID(), targetClientEventId: cid, baseRev: rev, minutes: 20 },
    ]).expect(200);
    expect(res.body.results.map((r: { status: string }) => r.status)).toEqual(['duplicate', 'updated']);
    expect(res.body.results[1].record).toMatchObject({ minutes: 20 });
    const del = await sync([{ op: 'delete', clientEventId: randomUUID(), targetClientEventId: cid }]).expect(200);
    expect(del.body.results[0].status).toBe('deleted');
    const gone = (await db.query(`SELECT deleted_at FROM records WHERE client_event_id = $1`, [cid])) as { deleted_at: Date | null }[];
    expect(gone[0]!.deleted_at).not.toBeNull();
    // 서버에 없는 ID: delete 는 지울 게 없으니 deleted, update 는 NOT_FOUND, 둘 다 없으면 VALIDATION
    const none = await sync([
      { op: 'delete', clientEventId: randomUUID(), targetClientEventId: randomUUID() },
      { op: 'update', clientEventId: randomUUID(), targetClientEventId: randomUUID(), baseRev: 0, minutes: 5 },
      { op: 'update', clientEventId: randomUUID(), baseRev: 0, minutes: 5 },
    ]).expect(200);
    expect(none.body.results.map((r: { status: string; error?: { code: string } }) => r.error?.code ?? r.status)).toEqual(['deleted', 'NOT_FOUND', 'VALIDATION']);
  });

  it('100건 넘으면 400(요청 전체)', async () => {
    const many = Array.from({ length: 101 }, () => ({ op: 'delete', clientEventId: randomUUID(), recordId: randomUUID() }));
    await sync(many).expect(400);
  });
});
