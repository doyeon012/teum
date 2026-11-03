import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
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

// 응원 이모지(#40) — 끝 기준: 응원을 보내면 상대 챌린지 탭(GET /groups)에 보인다. 같은 이모지는 하루 한 번, 댓글 없음.
describe('POST /v1/cheers · 받은 응원', () => {
  let app: INestApplication;
  let db: DataSource;
  const http = () => request(app.getHttpServer());
  const tokenOf = async (sub: string) =>
    (
      await http()
        .post('/v1/auth/google')
        .send({ idToken: `google:${sub}` })
        .expect(200)
    ).body.token as string;
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  let owner: string;
  let mate: string;
  let stranger: string;
  let challengeId: string;
  const view = async (t: string) => (await http().get('/v1/groups').set(auth(t)).expect(200)).body.groups[0];
  const memberIdOf = async (t: string, nickname: string) =>
    ((await view(t)).challenges[0].members as { memberId: string; nickname: string }[]).find(
      (m) => m.nickname === nickname,
    )!.memberId;
  const cheer = (t: string, memberId: string, emoji: string) =>
    http().post('/v1/cheers').set(auth(t)).send({ memberId, emoji });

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
    owner = await tokenOf('ch-owner');
    mate = await tokenOf('ch-mate');
    stranger = await tokenOf('ch-stranger');
    await db.query(`UPDATE users SET nickname = '하늘' WHERE google_sub = 'ch-owner'`);
    await db.query(`UPDATE users SET nickname = '가람' WHERE google_sub = 'ch-mate'`);
    const g = (await http().post('/v1/groups').set(auth(owner)).send({ name: '아침반' }).expect(201)).body;
    await http().post(`/v1/invites/${g.inviteCode}/accept`).set(auth(mate)).send({}).expect(200);
    challengeId = (
      await http()
        .post('/v1/challenges')
        .set(auth(owner))
        .send({
          name: '같이 걷기',
          measure: 'time',
          period: 'week',
          repeats: true,
          target: 60,
          scope: 'group',
          groupId: g.id,
        })
        .expect(201)
    ).body.challenge.id;
    await http().post(`/v1/challenges/${challengeId}/members`).set(auth(mate)).send({ target: 30 }).expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  it('보내면 상대 그룹 카드에 보이고, 내 줄에는 오늘 보낸 이모지가 눌린 채', async () => {
    const mateMember = await memberIdOf(owner, '가람');
    expect((await cheer(owner, mateMember, '👏').expect(200)).body).toMatchObject({ emoji: '👏', sent: true });
    expect((await cheer(owner, mateMember, '🔥').expect(200)).body.sent).toBe(true);

    const mine = await view(owner);
    expect(
      mine.challenges[0].members.find((m: { nickname: string }) => m.nickname === '가람').cheeredToday.sort(),
    ).toEqual(['👏', '🔥'].sort());
    expect(mine.challenges[0].members.find((m: { nickname: string }) => m.nickname === '하늘').cheeredToday).toEqual(
      [],
    );
    expect(mine.cheers).toEqual([]); // 보낸 사람 쪽 받은 응원은 없음

    const theirs = await view(mate);
    expect(
      theirs.cheers.map((c: { emoji: string; fromNickname: string; challengeName: string }) => [
        c.emoji,
        c.fromNickname,
        c.challengeName,
      ]),
    ).toEqual([
      ['🔥', '하늘', '같이 걷기'],
      ['👏', '하늘', '같이 걷기'],
    ]);
  });

  it('같은 이모지는 하루 한 번(에러 없이 sent=false), 나·그룹 밖·없는 이모지는 막음', async () => {
    const mateMember = await memberIdOf(owner, '가람');
    const ownerMember = await memberIdOf(owner, '하늘');
    expect((await cheer(owner, mateMember, '👏').expect(200)).body).toMatchObject({ emoji: '👏', sent: false });
    const [{ n }] = (await db.query(`SELECT count(*)::int AS n FROM cheers WHERE emoji = '👏'`)) as [{ n: number }];
    expect(n).toBe(1);
    await cheer(owner, ownerMember, '💪').expect(400); // 나에게
    await cheer(stranger, mateMember, '💪').expect(404); // 그룹 밖
    await cheer(owner, mateMember, '😀').expect(400); // 4개 밖
    await http()
      .post('/v1/cheers')
      .set(auth(owner))
      .send({ memberId: mateMember, emoji: '❤️', comment: 'hi' })
      .expect(400); // 댓글 없음
  });

  it('그룹을 나간 사람에게는 못 보내고, 탈퇴하면 응원도 지워진다', async () => {
    const mateMember = await memberIdOf(owner, '가람');
    const groupId = (await view(owner)).id as string;
    await http().delete(`/v1/groups/${groupId}/members/me`).set(auth(mate)).expect(204);
    await cheer(owner, mateMember, '❤️').expect(404);
    await http().delete('/v1/me').set(auth(owner)).expect(204);
    const [{ n }] = (await db.query('SELECT count(*)::int AS n FROM cheers')) as [{ n: number }];
    expect(n).toBe(0);
  });
});
