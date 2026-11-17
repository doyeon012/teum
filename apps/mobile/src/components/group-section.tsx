// 12번 그룹 탭의 '내 그룹'(#38): 그룹마다 이름·멤버·초대 링크 복사, 아직 안 들어간 그룹 챌린지 '같이 하기', 이 그룹 챌린지 만들기.
// #39: 그룹 챌린지마다 멤버 진행(이름순, 순위 없음)과 평균. 쉬는 사람 '—', 목표 전 '목표 전'.
// #41: 카드 아래 '그룹 나가기'(확인 한 번) — 그룹 일은 카드 한곳에(설정 화면 대신, 11-02).
// #40: 카드 맨 위 받은 응원(최근 3줄), 멤버 줄(나 말고) 아래 이모지 4개 — 같은 것 하루 한 번, 댓글 없음. 링크 다시 만들기는 주인만(그룹 카드 안 — 그룹 일은 한곳에, 11-02 결정).
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { BattleSection } from '@/components/battle-section';
import { Button, Card, Dialog, ListRow, ProgressBar, Pressable, Text } from '@/components/ui';
import { Avatar } from '@/components/league';
import {
  ApiError,
  CHEER_EMOJIS,
  type CheerEmoji,
  createGroup,
  type Group,
  type GroupChallenge,
  leaveGroup,
  regenerateInviteCode,
  sendCheer,
  sendPersonCheer,
} from '@/lib/api';
import { PERIOD_LABEL } from '@/lib/challenge-draft';
import { inviteUrl, shareInvite } from '@/lib/invite';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

const NAME_MAX = 20; // 서버 ck_groups_name

export function GroupSection({ groups, onChanged }: { groups: Group[]; onChanged: () => void }) {
  return (
    <View style={styles.list}>
      {groups.map((g) => (
        <GroupCard key={g.id} group={g} onChanged={onChanged} />
      ))}
    </View>
  );
}

// 그룹 만들기 — 그룹 탭 머리 '+'를 누르면 맨 위에 이름 칸 카드(11-12 도연 '만들기 위치가 저기가 맞니?' — 목록 아래 글자 버튼이었음).
// 만들면 바로 그 그룹 화면으로(초대 링크 복사가 다음 할 일).
export function CreateGroup({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const c = usePalette();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!open) return null;
  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const g = await createGroup(trimmed);
      onClose();
      setName('');
      onCreated();
      // 만든 직후 그 그룹 화면으로 — 맨 위 '초대 링크 복사'가 다음 할 일(#165 한 바퀴 — 목록에 머물러 초대가 한 번 더 안쪽이었음)
      router.push(`/group/${g.id}` as Href);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '만들기 실패');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <Text kind="strong">그룹 만들기</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="예: 아침반, 우리 가족"
        placeholderTextColor={c.inkSub}
        maxLength={NAME_MAX}
        autoFocus
        autoComplete="off"
        autoCorrect={false}
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
        accessibilityLabel="그룹 이름"
        style={[styles.input, { borderColor: c.line, color: c.ink, backgroundColor: c.bg }]}
      />
      {err ? (
        <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
          {err}
        </Text>
      ) : null}
      <View style={styles.rowEnd}>
        <Button kind="text" onPress={onClose} disabled={busy}>
          취소
        </Button>
        <Button onPress={() => void submit()} busy={busy} disabled={!name.trim()}>
          만들기
        </Button>
      </View>
    </Card>
  );
}

export function GroupCard({
  group,
  onChanged,
  onGrow,
}: {
  group: Group;
  onChanged: () => void;
  onGrow?: () => void; // 대결 신청 칸이 펼쳐짐 — 화면이 아래로 내린다
}) {
  const c = usePalette();
  const [note, setNote] = useState<string | null>(null); // 복사 결과 한 줄
  const [shownUrl, setShownUrl] = useState<string | null>(null); // 복사 실패 땐 링크 글자를 보여 줌
  const [confirmNew, setConfirmNew] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [busy, setBusy] = useState(false);
  const members = group.members.map((m) => (m.isMe ? `${m.nickname}(나)` : m.nickname)).join(' · ');

  const copy = async () => {
    const url = inviteUrl(group.inviteCode);
    const r = await shareInvite(url, group.name);
    setShownUrl(r === 'failed' ? url : null);
    setNote(r === 'copied' ? '링크 복사됨' : r === 'failed' ? '복사 실패 · 아래 링크를 길게 눌러 복사' : null);
  };
  const regenerate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await regenerateInviteCode(group.id);
      setConfirmNew(false);
      setNote('새 링크로 변경');
      setShownUrl(null);
      onChanged();
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : '다시 만들기 실패');
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await leaveGroup(group.id);
      onChanged(); // 카드가 목록에서 빠지고, 정하기 카드에서도 그 그룹 챌린지가 빠짐
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : '나가기 실패');
      setBusy(false);
    }
  };
  const alone = group.members.length === 1;

  return (
    <View style={styles.card}>
      {/* (11-12 도연 '위에서 아래로 쭉 뿌려서 어지러워') 이름은 화면 머리에 한 번만. 칸 = 멤버 카드 → 같이 하는 챌린지 카드 → 대결 카드 → 맨 아래 글자 버튼 */}
      <Card style={styles.membersCard}>
        <View style={styles.membersRow}>
          <View style={styles.avs} accessible accessibilityLabel={`${group.members.length}명 · ${members}`}>
            {group.members.slice(0, 5).map((m, k) => (
              <View key={`${k}-${m.nickname}`} style={k > 0 ? styles.avOver : undefined}>
                <Avatar name={m.nickname} size={32} ring={c.surface} />
              </View>
            ))}
          </View>
          <View style={styles.grow}>
            <Text kind="strong" num>{`${group.members.length}명`}</Text>
            <Text kind="xs" color="inkSub" numberOfLines={1}>
              {members}
            </Text>
          </View>
          {/* 혼자면 초대가 다음 할 일이라 진한 버튼(11-13 시안 8) */}
          <Button kind={alone ? 'primary' : 'secondary'} small onPress={() => void copy()}>
            초대
          </Button>
        </View>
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

      {/* 받은 응원(#40) — 사실만, 최근 3줄 */}
      {group.cheers.length ? (
        <View style={styles.sec}>
          <Text kind="strong" accessibilityRole="header">
            받은 응원
          </Text>
          <Card style={styles.cheers}>
            {group.cheers.slice(0, 3).map((x, i) => (
              <Text key={i} kind="sub" numberOfLines={1}>
                {x.emoji} {x.fromNickname}
                <Text kind="xs" color="inkSub">
                  {` · ${x.challengeName} · ${dayKo(x.onDate)}`}
                </Text>
              </Text>
            ))}
          </Card>
        </View>
      ) : null}

      {/* 같이 하는 챌린지(#39) — 카드 하나에 줄, 맨 아래 '+ 같이 할 챌린지' */}
      <View style={styles.sec}>
        <Text kind="strong" accessibilityRole="header">
          같이 하는 챌린지
        </Text>
        <Card style={styles.listCard}>
          {group.challenges.map((ch, i) => (
            <ChallengeProgress key={ch.id} ch={ch} first={i === 0} startOpen={group.challenges.length === 1} />
          ))}
          <ListRow
            first={group.challenges.length === 0}
            accent
            title="+ 같이 할 챌린지"
            onPress={() => router.push({ pathname: '/challenges/new', params: { groupId: group.id } } as Href)}
          />
        </Card>
      </View>

      <BattleSection group={group} onGrow={onGrow} />

      {/* 맨 아래 글자 버튼 — 누르면 확인 창(11-12 도연 '나가시겠습니까? 이것도 있어야지') */}
      <View style={styles.rowCenter}>
        {group.isOwner ? (
          <Button kind="text" onPress={() => setConfirmNew(true)} style={styles.textBtn}>
            링크 다시 만들기
          </Button>
        ) : null}
        {group.isOwner ? (
          <Text kind="xs" color="inkSub" aria-hidden>
            ·
          </Text>
        ) : null}
        <Button kind="text" onPress={() => setConfirmLeave(true)} style={styles.textBtn}>
          그룹 나가기
        </Button>
      </View>
      <Dialog
        open={confirmLeave}
        title="그룹을 나갈까요?"
        body={
          alone
            ? '그룹 삭제 · 기록 유지'
            : `그룹 챌린지에서도 빠짐 · 기록 유지${group.isOwner ? ' · 주인은 다음 멤버에게' : ''}`
        }
        onClose={() => setConfirmLeave(false)}
        actions={[
          { label: '나가기', kind: 'danger', onPress: () => void leave(), disabled: busy },
          { label: '취소', kind: 'plain', onPress: () => setConfirmLeave(false) },
        ]}
      />
      <Dialog
        open={confirmNew}
        title="링크를 다시 만들까요?"
        body="예전 링크는 바로 막혀요"
        onClose={() => setConfirmNew(false)}
        actions={[
          { label: '다시 만들기', kind: 'primary', onPress: () => void regenerate(), busy },
          { label: '취소', kind: 'plain', onPress: () => setConfirmNew(false) },
        ]}
      />
    </View>
  );
}

// 그룹 챌린지 하나: 이름·기간·평균 + 멤버 줄. 안 들어갔으면 '같이 하기 ›'(누르면 13번 참여 모드)
// 처음엔 머리 한 줄로 접어 둔다(#165 — 멤버 줄 + 응원 줄이 챌린지마다 펼쳐져 그룹 화면이 한 화면을 넘었음). 하나뿐이면 펼친 채.
function ChallengeProgress({ ch, first, startOpen }: { ch: GroupChallenge; first: boolean; startOpen: boolean }) {
  const c = usePalette();
  const [open, setOpen] = useState(startOpen);
  const pct = (r: number) => `${Math.floor(r * 100 + 1e-9)}%`; // 서버가 이미 내림(다 채우기 전엔 100% 아님)
  const mine = ch.members.find((m) => m.isMe);
  // 접었을 때 오른쪽 요약: 평균(2명 이상) → 내 % → 몇 명
  const summary =
    ch.average !== null
      ? `평균 ${pct(ch.average)}`
      : mine?.state === 'ok' && mine.rate !== null
        ? `나 ${pct(mine.rate)}`
        : `${ch.members.length}명`;
  return (
    <View style={[styles.block, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${ch.name} ${PERIOD_LABEL[ch.period]}, ${summary}, ${open ? '접기' : '멤버 보기'}`}
        style={styles.head}
      >
        <Text kind="strong" style={styles.grow} numberOfLines={1}>
          {ch.name}
          <Text kind="xs" color="inkSub">
            {`  ${PERIOD_LABEL[ch.period]}`}
          </Text>
        </Text>
        <Text kind="xs" color="inkSub" num>
          {summary}
        </Text>
        <Svg width={14} height={14} viewBox="0 0 20 20" fill="none" aria-hidden>
          <Path
            d={open ? 'M5 12.5 10 7.5l5 5' : 'M5 7.5l5 5 5-5'}
            stroke={c.inkSub}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </Pressable>
      {!open && ch.average !== null ? <ProgressBar ratio={ch.average} /> : null}
      {(open ? ch.members : []).map((m, i) => (
        <View key={`${i}-${m.nickname}`} style={styles.member}>
          <View
            style={styles.memberRow}
            accessible
            accessibilityLabel={`${m.nickname} ${m.state === 'ok' && m.rate !== null ? pct(m.rate) : m.state === 'rest' ? '쉬는 중' : '목표 전'}`}
          >
            <Text kind="sub" style={styles.name} numberOfLines={1}>
              {m.isMe ? `${m.nickname}(나)` : m.nickname}
            </Text>
            {m.state === 'ok' && m.rate !== null ? (
              <>
                <View style={styles.grow}>
                  <ProgressBar ratio={m.rate} />
                </View>
                <Text kind="xs" num style={styles.pct}>
                  {pct(m.rate)}
                </Text>
              </>
            ) : (
              <Text kind="xs" color="inkSub" style={styles.grow}>
                {m.state === 'rest' ? '—' : '목표 전'}
              </Text>
            )}
          </View>
          {!m.isMe ? (
            <CheerRow
              key={`${m.memberId}:${m.cheeredToday.join()}`}
              memberId={m.memberId}
              nickname={m.nickname}
              sentToday={m.cheeredToday}
            /> /* 날이 바뀌어 서버가 비워 보내면 다시 맞춤(#124) */
          ) : null}
        </View>
      ))}
      {!ch.joined ? (
        <Pressable
          onPress={() => router.push({ pathname: '/challenges/new', params: { join: ch.id } })}
          accessibilityRole="button"
          accessibilityLabel={`${ch.name} 같이 하기`}
          style={styles.joinRow}
        >
          <Text kind="strong" color="accent">
            같이 하기 ›
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// 오늘 · 어제 · 11/1
function dayKo(date: string): string {
  const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10); // KST
  const yesterday = new Date(Date.now() + 9 * 3_600_000 - 86_400_000).toISOString().slice(0, 10);
  return date === today
    ? '오늘'
    : date === yesterday
      ? '어제'
      : `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
}

// 멤버 한 사람에게 이모지 4개. 오늘 보낸 건 눌린 채(서버 cheeredToday + 이번에 누른 것) — 하루 한 번이라 다시 눌러도 안 감
// 응원 이모지 4개(#40). 그룹 카드 멤버 줄은 memberId, 순위(30번)는 사람에게 toUserId(#124)
export function CheerRow({
  memberId,
  toUserId,
  nickname,
  sentToday,
}: {
  memberId?: string;
  toUserId?: string;
  nickname: string;
  sentToday: string[];
}) {
  const c = usePalette();
  const [sent, setSent] = useState<Set<string>>(() => new Set(sentToday));
  const [err, setErr] = useState<string | null>(null);
  const send = async (e: CheerEmoji) => {
    if (sent.has(e)) return;
    setSent((s) => new Set(s).add(e)); // 바로 눌린 채로 — 실패하면 되돌림
    setErr(null);
    try {
      if (memberId) await sendCheer(memberId, e);
      else if (toUserId) await sendPersonCheer(toUserId, e);
    } catch (x) {
      setSent((s) => {
        const n = new Set(s);
        n.delete(e);
        return n;
      });
      setErr(x instanceof ApiError ? x.message : '오프라인');
    }
  };
  return (
    <View style={styles.cheerRow}>
      {CHEER_EMOJIS.map((e) => {
        const on = sent.has(e);
        return (
          <Pressable
            key={e}
            onPress={() => void send(e)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${nickname}에게 ${e} 응원${on ? ', 오늘 보냄' : ''}`}
            style={[
              styles.cheerBtn,
              { borderColor: on ? c.accent : c.line, backgroundColor: on ? c.soft : 'transparent' },
            ]}
          >
            <Text kind="xs">{e}</Text>
          </Pressable>
        );
      })}
      {err ? (
        <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
          {err}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s },
  card: { gap: space.l },
  membersCard: { gap: space.s },
  membersRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  avs: { flexDirection: 'row' },
  avOver: { marginLeft: -8 },
  sec: { gap: space.s },
  listCard: { paddingVertical: space.xs, gap: 0 },
  rowCenter: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.s },
  inviteBlock: { gap: space.xs },
  stretch: { alignSelf: 'stretch' },
  cheers: { gap: 2 },
  cheerRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexWrap: 'wrap' }, // 320 폭에서 4개가 한 줄에(이름 칸만큼 들이면 두 줄로 꺾임)
  cheerBtn: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    minWidth: 40,
    minHeight: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 36 },
  grow: { flex: 1 },
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    minHeight: 44,
  },
  joinRow: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' },
  block: { gap: space.s, paddingVertical: space.m },
  member: { gap: space.xs },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 22 },
  name: { width: 88 },
  pct: { width: 36, textAlign: 'right' },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.s, flexWrap: 'wrap' },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  footer: { gap: space.s, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.s },
  textBtn: { paddingHorizontal: 0, height: 36 },
  confirm: { gap: space.s },
});
