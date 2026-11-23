// 그룹 화면 '대결' 칸(#42 → 11-18 시안: 순위 · 챌린지 · 대결 세 칸 중 하나). 팀 단위만 — 개인 순위 없음. 점수·결과는 #43.
// 없으면 주인에게 '대결 신청'(평균 · 챌린지 하나 → 초대 링크), 초대 중이면 링크 복사·취소,
// 수락됐으면 큰 숫자 둘(우리 41% : 상대 38%) + 지금까지 몇 승 몇 패 + 점수 방식 줄, 맨 아래 작은 글자 '대결 끝내기'(주인).
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Chip, Text } from '@/components/ui';
import { ApiError, type Battle, createBattle, getGroupBattle, type Group, stopBattle } from '@/lib/api';
import { battleLine, pct } from '@/lib/battle';
import { battleUrl, shareInvite } from '@/lib/invite';
import { space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';
import { useApi } from '@/lib/use-api';

const RESULT = { win: '승', lose: '패', draw: '무' } as const;
const MD = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

// onGrow = 신청 칸이 펼쳐져 길어졌을 때 — 그룹 화면이 맨 아래로 내려 버튼이 화면 밖에 잘리지 않게(11-17 QA)
export function BattleSection({ group, onGrow }: { group: Group; onGrow?: () => void }) {
  const c = usePalette();
  const battle = useApi((signal) => getGroupBattle(group.id, signal), [group]); // 그룹 묶음을 다시 불러오면(탭 포커스 등) 대결 칸도 — 상대 수락·주 바뀜(#124)
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'avg' | 'challenge'>('avg');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [shownUrl, setShownUrl] = useState<string | null>(null);

  const copy = async (code: string) => {
    const url = battleUrl(code);
    const r = await shareInvite(url, `${group.name} 팀 대결`);
    setShownUrl(r === 'failed' ? url : null);
    setNote(
      r === 'copied' ? '대결 링크 복사됨' : r === 'failed' ? '복사 실패 · 아래 링크를 길게 눌러 복사' : null,
    );
  };
  const run = async (fn: () => Promise<unknown>, fail: string) => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : fail);
    } finally {
      setBusy(false);
    }
  };

  if (!battle.data) return null; // 불러오는 중·실패 — 대결 칸만 숨김
  const b: Battle | null = battle.data.battle;
  const season = battle.data.season;
  const canStart = group.isOwner && group.members.length >= 2;
  // 대결 점수는 주 그룹 챌린지로만 셈 — 없으면 평균 대결은 매주 비김이라 막음(11-17 #165, 서버 NO_GROUP_CHALLENGE)
  const weekChallenges = group.challenges.filter((ch) => ch.period === 'week');
  const noWeek = weekChallenges.length === 0;

  // 대결이 없고 내가 신청할 수도 없으면(주인 아님 · 혼자) 사실 한 줄만
  if (!b && !canStart)
    return (
      <Card>
        <Text kind="sub" color="inkSub">
          {group.members.length < 2 ? '대결은 2명부터' : '진행 중인 대결 없음'}
        </Text>
      </Card>
    );
  const mine = season?.teams.find((t) => t.isMine);
  return (
    <View style={styles.sec}>
      <Card style={styles.box}>
        {!b ? (
          !open ? (
            <View style={styles.startRow}>
              <Text kind="sub" color="inkSub" style={styles.grow}>
                다른 그룹과 매주 평균 달성률 대결
              </Text>
              <Button
                kind="secondary"
                tiny
                onPress={() => {
                  setOpen(true);
                  onGrow?.();
                }}
              >
                대결 신청
              </Button>
            </View>
          ) : (
            <View style={styles.form}>
              <View style={styles.chips}>
                <Chip
                  label="그룹 챌린지 전부 평균"
                  on={mode === 'avg' && !noWeek}
                  onPress={() => setMode('avg')}
                  disabled={noWeek}
                />
                <Chip
                  label="챌린지 하나로"
                  on={mode === 'challenge' && !noWeek}
                  onPress={() => {
                    setMode('challenge');
                    onGrow?.();
                  }}
                  disabled={noWeek}
                />
              </View>
              {noWeek ? (
                <Text kind="xs" color="inkSub">
                  주 그룹 챌린지 있어야 대결
                </Text>
              ) : null}
              {mode === 'challenge' && !noWeek ? (
                <View style={styles.chips}>
                  {weekChallenges.map((ch) => (
                    <Chip
                      key={ch.id}
                      label={ch.name}
                      on={challengeId === ch.id}
                      onPress={() => setChallengeId(ch.id)}
                    />
                  ))}
                </View>
              ) : null}
              <View style={styles.rowEnd}>
                <Button kind="text" onPress={() => setOpen(false)} disabled={busy}>
                  취소
                </Button>
                <Button
                  kind="secondary"
                  busy={busy}
                  disabled={noWeek || (mode === 'challenge' && !challengeId)}
                  onPress={() =>
                    void run(async () => {
                      const made = await createBattle(
                        group.id,
                        mode === 'avg' ? { mode } : { mode, challengeId: challengeId as string },
                      );
                      setOpen(false);
                      battle.reload();
                      if (made.inviteCode) await copy(made.inviteCode);
                    }, '신청 실패')
                  }
                >
                  초대 링크 만들기
                </Button>
              </View>
            </View>
          )
        ) : b.status === 'invited' ? (
          <>
            <Text kind="sub" color="inkSub">
              상대 팀을 기다리는 중 · {b.mode === 'avg' ? '그룹 챌린지 평균' : `챌린지 ‘${b.myChallengeName ?? ''}’`}
            </Text>
            <View style={styles.rowWrap}>
              {b.inviteCode ? (
                <Button kind="secondary" onPress={() => void copy(b.inviteCode as string)}>
                  대결 링크 복사
                </Button>
              ) : null}
              {b.canStop ? (
                <Button
                  kind="text"
                  onPress={() => void run(async () => (await stopBattle(b.id), battle.reload()), '취소 실패')}
                  disabled={busy}
                >
                  초대 취소
                </Button>
              ) : null}
            </View>
          </>
        ) : (
          <>
            <Text kind="sub" color="inkSub">
              {`vs ${b.opponent?.name ?? '상대 팀'} · ${b.opponent?.memberCount ?? 0}명`}
            </Text>
            {/* 큰 숫자 둘 — 우리(포인트색) : 상대. 그 주가 아직 안 왔으면 시작 주만 */}
            {b.live ? (
              <View
                style={styles.score}
                accessible
                accessibilityLabel={`우리 ${pct(b.live.myScore)}, 상대 ${pct(b.live.theirScore)}, 집계 중`}
              >
                <View>
                  <Text kind="xs" color="teum" style={styles.bold}>
                    우리
                  </Text>
                  <Text num color="teum" style={styles.big}>
                    {pct(b.live.myScore)}
                  </Text>
                </View>
                <Text color="inkSub" style={styles.colon} aria-hidden>
                  :
                </Text>
                <View style={styles.right}>
                  <Text kind="xs" color="inkSub" style={styles.bold}>
                    상대
                  </Text>
                  <Text num style={styles.big}>
                    {pct(b.live.theirScore)}
                  </Text>
                </View>
              </View>
            ) : (
              <Text kind="title2" num>
                {b.weekStart ? `${MD(b.weekStart)} 주 시작` : '시작 전'}
              </Text>
            )}
            <View style={[styles.rule, { backgroundColor: c.line }]} />
            {mine ? (
              <View style={styles.fact}>
                <Text kind="sub" color="inkSub">
                  {`${Number(season?.month.slice(5, 7))}월 전적`}
                </Text>
                <Text kind="sub" num style={styles.bold}>
                  {`${mine.wins}승 ${mine.losses}패${mine.draws ? ` ${mine.draws}무` : ''}`}
                </Text>
              </View>
            ) : null}
            <View style={styles.fact}>
              <Text kind="sub" color="inkSub">
                점수
              </Text>
              <Text kind="sub" numberOfLines={1} style={[styles.bold, styles.factVal]}>
                {b.mode === 'avg'
                  ? '그룹 챌린지 평균'
                  : `‘${b.myChallengeName ?? ''}’ vs ‘${b.theirChallengeName ?? ''}’`}
                {b.stopped ? ' · 이번 주까지' : ' · 매주'}
              </Text>
            </View>
            {/* 우리 팀원(이름순 — 팀 안에서 줄 세우지 않음). 상대 팀은 점수·인원만(#43) */}
            {b.live?.members.map((m, i) => (
              <View key={`${i}-${m.nickname}`} style={styles.fact}>
                <Text kind="sub" color="inkSub" style={styles.grow} numberOfLines={1}>
                  {m.isMe ? `${m.nickname}(나)` : m.nickname}
                </Text>
                <Text kind="sub" color={m.state === 'ok' ? 'ink' : 'inkSub'} num>
                  {m.state === 'rest' ? '쉬는 중' : m.state === 'noTarget' ? '목표 안 정함' : pct(m.rate)}
                </Text>
              </View>
            ))}
          </>
        )}
        {/* 지난 대결 — 사실 한 줄(우리 : 상대 · 승패) */}
        {b?.lastResult && b.lastResult.weekStart !== b.weekStart ? (
          <View style={styles.fact} accessible accessibilityLabel={`지난 대결 ${battleLine(b.lastResult, group.name)}`}>
            <Text kind="sub" color="inkSub">
              지난 대결
            </Text>
            <Text kind="sub" num style={styles.bold}>
              {`${pct(b.lastResult.myScore)} : ${pct(b.lastResult.theirScore)} · ${RESULT[b.lastResult.result]}`}
            </Text>
          </View>
        ) : null}
        {/* 이번 달 팀 순위(#44) — 팀 단위만, 개인 순위 없음. 우리 팀 줄만 굵게 */}
        {season && season.teams.length > 1 ? (
          <>
            <View style={[styles.rule, { backgroundColor: c.line }]} />
            <Text kind="sub" color="inkSub">
              {`${Number(season.month.slice(5, 7))}월 팀 순위`}
            </Text>
            {season.teams.map((t, i) => (
              <View key={`${i}-${t.name}`} style={styles.fact}>
                <Text
                  kind="sub"
                  color={t.isMine ? 'ink' : 'inkSub'}
                  style={[styles.grow, t.isMine && styles.bold]}
                  numberOfLines={1}
                >
                  {`${t.rank}  ${t.name}${t.isMine ? ' (우리)' : ''}`}
                </Text>
                <Text kind="sub" color={t.isMine ? 'ink' : 'inkSub'} num style={t.isMine && styles.bold}>
                  {`${t.wins}승 ${t.losses}패${t.draws ? ` ${t.draws}무` : ''}`}
                </Text>
              </View>
            ))}
          </>
        ) : null}
        {/* 맨 아래 작은 글자 '대결 끝내기'(주인) */}
        {b && b.status !== 'invited' ? (
          <>
            {b.canStop ? (
              confirmStop ? (
                <View style={styles.rowEnd}>
                  <Text kind="xs" color="inkSub" style={styles.grow}>
                    이번 주 결과까지 나오고 끝
                  </Text>
                  <Button kind="text" tiny onPress={() => setConfirmStop(false)} disabled={busy}>
                    취소
                  </Button>
                  <Button
                    kind="secondary"
                    tiny
                    busy={busy}
                    onPress={() =>
                      void run(
                        async () => (await stopBattle(b.id), setConfirmStop(false), battle.reload()),
                        '끝내기 실패',
                      )
                    }
                  >
                    끝내기
                  </Button>
                </View>
              ) : (
                <Button kind="text" tiny onPress={() => setConfirmStop(true)} style={styles.center}>
                  대결 끝내기
                </Button>
              )
            ) : null}
          </>
        ) : null}
        {note ? (
          <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
            {note}
          </Text>
        ) : null}
        {shownUrl ? (
          <Text kind="xs" selectable>
            {shownUrl}
          </Text>
        ) : null}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  sec: { gap: space.s },
  box: { gap: space.s },
  startRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  score: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  big: { fontSize: 34, lineHeight: 40, fontWeight: '800' },
  colon: { fontSize: 20, lineHeight: 34 },
  right: { alignItems: 'flex-end' },
  rule: { height: StyleSheet.hairlineWidth },
  fact: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.m },
  factVal: { flexShrink: 1 },
  bold: { fontWeight: '700' },
  center: { alignSelf: 'center' },
  form: { gap: space.s },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  rowEnd: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.s, flexWrap: 'wrap' },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  grow: { flex: 1 },
});
