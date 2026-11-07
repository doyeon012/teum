// 그룹 카드의 '팀 대결' 칸(#42). 팀 단위만 — 개인 순위 없음. 점수·결과는 #43.
// 없으면 주인에게 '다른 그룹에 대결 신청'(평균 · 챌린지 하나 → 초대 링크), 초대 중이면 링크 복사·취소, 수락됐으면 상대·시작 주·그만두기(주인).
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Chip, Text } from '@/components/ui';
import { ApiError, type Battle, createBattle, getGroupBattle, type Group, stopBattle } from '@/lib/api';
import { battleLine, pct } from '@/lib/battle';
import { battleUrl, shareInvite } from '@/lib/invite';
import { space } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';

const MD = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

export function BattleSection({ group }: { group: Group }) {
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
      r === 'copied'
        ? '대결 링크를 복사했어요 · 상대 그룹 주인에게 보내요'
        : r === 'failed'
          ? '복사가 안 돼요 · 아래 링크를 길게 눌러 복사해요'
          : null,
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

  return (
    <View style={[styles.box, { borderColor: c.line }]}>
      <Text kind="sub" color="inkSub">
        다른 그룹과 대결
      </Text>
      {!b ? (
        !canStart ? (
          <Text kind="xs" color="inkSub">
            {group.isOwner
              ? '2명부터 다른 그룹과 한 주 겨룰 수 있어요'
              : '그룹 주인이 다른 그룹에 대결을 신청할 수 있어요'}
          </Text>
        ) : !open ? (
          <Button kind="text" onPress={() => setOpen(true)} style={styles.textBtn}>
            다른 그룹에 대결 신청
          </Button>
        ) : (
          <View style={styles.form}>
            <Text kind="xs" color="inkSub">
              시간보다 목표를 잘 채운 팀이 이겨요 · 평균 달성률
            </Text>
            <View style={styles.chips}>
              <Chip label="그룹 챌린지 전부 평균" on={mode === 'avg'} onPress={() => setMode('avg')} />
              <Chip
                label="챌린지 하나로"
                on={mode === 'challenge'}
                onPress={() => setMode('challenge')}
                disabled={group.challenges.length === 0}
              />
            </View>
            {mode === 'challenge' ? (
              <View style={styles.chips}>
                {group.challenges.map((ch) => (
                  <Chip key={ch.id} label={ch.name} on={challengeId === ch.id} onPress={() => setChallengeId(ch.id)} />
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
                disabled={mode === 'challenge' && !challengeId}
                onPress={() =>
                  void run(async () => {
                    const made = await createBattle(
                      group.id,
                      mode === 'avg' ? { mode } : { mode, challengeId: challengeId as string },
                    );
                    setOpen(false);
                    battle.reload();
                    if (made.inviteCode) await copy(made.inviteCode);
                  }, '대결을 신청하지 못했어요')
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
                onPress={() => void run(async () => (await stopBattle(b.id), battle.reload()), '취소하지 못했어요')}
                disabled={busy}
              >
                초대 취소
              </Button>
            ) : null}
          </View>
        </>
      ) : (
        <>
          <Text kind="strong">
            vs {b.opponent?.name ?? '상대 팀'}
            <Text kind="xs" color="inkSub">
              {`  ${b.opponent?.memberCount ?? 0}명`}
            </Text>
          </Text>
          <Text kind="xs" color="inkSub">
            {b.weekStart ? `${MD(b.weekStart)} 주부터` : ''}
            {b.mode === 'avg'
              ? ' · 그룹 챌린지 평균'
              : ` · 우리 ‘${b.myChallengeName ?? ''}’ vs ‘${b.theirChallengeName ?? ''}’`}
            {b.stopped ? ` · ${b.weekStart ? MD(b.weekStart) : '이번'} 주까지만` : ' · 매주 이어져요'}
          </Text>
          {/* 그 주가 왔으면 집계 중 점수 + 우리 팀원(이름순 — 팀 안에서 줄 세우지 않음). 상대 팀은 점수·인원만(#43) */}
          {b.live ? (
            <View style={styles.live}>
              <Text kind="strong" num>
                {`우리 ${pct(b.live.myScore)} · ${b.opponent?.name ?? '상대'} ${pct(b.live.theirScore)}`}
                <Text kind="xs" color="inkSub">
                  {'  집계 중'}
                </Text>
              </Text>
              {b.live.members.map((m, i) => (
                <View key={`${i}-${m.nickname}`} style={styles.memberRow}>
                  <Text kind="xs" style={styles.grow} numberOfLines={1}>
                    {m.isMe ? `${m.nickname}(나)` : m.nickname}
                  </Text>
                  <Text kind="xs" color="inkSub" num>
                    {m.state === 'rest' ? '쉬는 중 · 평균에서 빠짐' : m.state === 'noTarget' ? '목표 전' : pct(m.rate)}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          {b.canStop ? (
            confirmStop ? (
              <View style={styles.rowEnd}>
                <Text kind="xs" color="inkSub" style={styles.grow}>
                  이번 주까지만 하고 끝나요
                </Text>
                <Button kind="text" onPress={() => setConfirmStop(false)} disabled={busy}>
                  취소
                </Button>
                <Button
                  kind="secondary"
                  busy={busy}
                  onPress={() =>
                    void run(
                      async () => (await stopBattle(b.id), setConfirmStop(false), battle.reload()),
                      '그만두지 못했어요',
                    )
                  }
                >
                  그만두기
                </Button>
              </View>
            ) : (
              <Button kind="text" onPress={() => setConfirmStop(true)} style={styles.textBtn}>
                대결 그만두기
              </Button>
            )
          ) : null}
        </>
      )}
      {/* 지난 대결 — 이겼든 졌든 사실만, 진 팀에도 '같이 ○% 채웠어요' */}
      {b?.lastResult && b.lastResult.weekStart !== b.weekStart ? (
        <Text kind="xs" color="accent">
          지난 대결 · {battleLine(b.lastResult, group.name)}
        </Text>
      ) : null}
      {/* 이번 달 팀 순위(#44) — 팀 단위만, 개인 순위 없음 */}
      {season ? (
        <View style={styles.season}>
          <Text kind="xs" color="inkSub">
            {Number(season.month.slice(5, 7))}월 팀 순위
          </Text>
          {season.teams.map((t, i) => (
            <View key={`${i}-${t.name}`} style={styles.memberRow}>
              <Text
                kind="xs"
                color={t.isMine ? 'accent' : 'ink'}
                style={[styles.grow, t.isMine && styles.mine]}
                numberOfLines={1}
              >
                {`${t.rank} · ${t.name}`}
              </Text>
              <Text kind="xs" color="inkSub" num>
                {`${t.wins}승 ${t.losses}패${t.draws ? ` ${t.draws}무` : ''}`}
              </Text>
            </View>
          ))}
        </View>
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
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.xs, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.m },
  textBtn: { alignSelf: 'flex-start', paddingHorizontal: 0, height: 36 },
  form: { gap: space.s },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  rowEnd: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.s, flexWrap: 'wrap' },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  grow: { flex: 1 },
  live: { gap: 2 },
  season: { gap: 2, paddingTop: space.xs },
  mine: { fontWeight: '700' },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
});
