// 12번 챌린지 탭의 '내 그룹'(#38): 그룹마다 이름·멤버·초대 링크 복사, 아직 안 들어간 그룹 챌린지 '같이 하기', 이 그룹 챌린지 만들기.
// #39: 그룹 챌린지마다 멤버 진행(이름순, 순위 없음)과 평균. 쉬는 사람 '—', 목표 전 '목표 전'.
// #41: 카드 아래 '그룹 나가기'(확인 한 번) — 그룹 일은 카드 한곳에(설정 화면 대신, 11-02). 응원은 뒤 이슈. 링크 다시 만들기는 주인만(그룹 카드 안 — 그룹 일은 한곳에, 11-02 결정).
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, ProgressBar, Pressable, Text } from '@/components/ui';
import { ApiError, createGroup, type Group, type GroupChallenge, leaveGroup, regenerateInviteCode } from '@/lib/api';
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

// '+ 그룹 만들기' — 누르면 이름 칸이 펼쳐짐. 만들면 바로 목록에 카드가 생기고 거기서 링크 복사.
export function CreateGroup({ onCreated }: { onCreated: () => void }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!open) {
    return (
      <Button kind="text" onPress={() => setOpen(true)}>
        + 같이 할 그룹 만들기
      </Button>
    );
  }
  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await createGroup(trimmed);
      setOpen(false);
      setName('');
      onCreated();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '만들지 못했어요');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <Text kind="strong">그룹 만들기</Text>
      <Text kind="xs" color="inkSub">
        만든 뒤 초대 링크를 보내요. 10명까지, 목표는 각자 정해요
      </Text>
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
        <Button kind="text" onPress={() => setOpen(false)} disabled={busy}>
          취소
        </Button>
        <Button onPress={() => void submit()} busy={busy} disabled={!name.trim()}>
          만들기
        </Button>
      </View>
    </Card>
  );
}

function GroupCard({ group, onChanged }: { group: Group; onChanged: () => void }) {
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
    setNote(r === 'copied' ? '링크를 복사했어요. 카톡에 붙여 넣어 보내요' : r === 'failed' ? '복사가 안 돼요. 아래 링크를 길게 눌러 복사해요' : null);
  };
  const regenerate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await regenerateInviteCode(group.id);
      setConfirmNew(false);
      setNote('새 링크를 만들었어요. 예전 링크로는 이제 못 들어와요');
      setShownUrl(null);
      onChanged();
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : '다시 만들지 못했어요');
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
      setNote(e instanceof ApiError ? e.message : '나가지 못했어요');
      setBusy(false);
    }
  };
  const alone = group.members.length === 1;

  return (
    <Card>
      <View style={styles.head}>
        <Text kind="strong" style={styles.grow}>
          {group.name}
        </Text>
        <Text kind="xs" color="inkSub" num>
          {group.members.length}명
        </Text>
      </View>
      <Text kind="sub" color="inkSub">
        {members}
      </Text>

      {group.challenges.map((ch) => (
        <ChallengeProgress key={ch.id} ch={ch} />
      ))}

      <Button kind="secondary" onPress={() => void copy()}>
        초대 링크 복사
      </Button>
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

      <View style={styles.rowWrap}>
        <Button kind="text" onPress={() => router.push({ pathname: '/challenges/new', params: { groupId: group.id } } as Href)}>
          + 이 그룹 챌린지
        </Button>
        {group.isOwner && !confirmNew ? (
          <Button kind="text" onPress={() => setConfirmNew(true)}>
            링크 다시 만들기
          </Button>
        ) : null}
        {!confirmLeave ? (
          <Button kind="text" onPress={() => setConfirmLeave(true)}>
            그룹 나가기
          </Button>
        ) : null}
      </View>
      {confirmLeave ? (
        <View style={styles.confirm}>
          <Text kind="sub">
            {alone
              ? '혼자 남은 그룹이라 나가면 그룹이 닫히고 초대 링크도 끝나요. 기록은 남아요'
              : `같이 하던 챌린지에서도 빠져요. 기록은 남고, 이어 하려면 혼자 챌린지를 새로 만들어요${group.isOwner ? '. 주인은 먼저 들어온 사람에게 넘어가요' : ''}`}
          </Text>
          <View style={styles.rowEnd}>
            <Button kind="text" onPress={() => setConfirmLeave(false)} disabled={busy}>
              취소
            </Button>
            <Button kind="secondary" onPress={() => void leave()} busy={busy}>
              나가기
            </Button>
          </View>
        </View>
      ) : null}
      {confirmNew ? (
        <View style={styles.confirm}>
          <Text kind="sub">링크가 엉뚱한 데 퍼졌을 때 써요. 예전 링크는 바로 막혀요</Text>
          <View style={styles.rowEnd}>
            <Button kind="text" onPress={() => setConfirmNew(false)} disabled={busy}>
              취소
            </Button>
            <Button kind="secondary" onPress={() => void regenerate()} busy={busy}>
              다시 만들기
            </Button>
          </View>
        </View>
      ) : null}
    </Card>
  );
}

// 그룹 챌린지 하나: 이름·기간·평균 + 멤버 줄. 안 들어갔으면 '같이 하기 ›'(누르면 13번 참여 모드)
function ChallengeProgress({ ch }: { ch: GroupChallenge }) {
  const c = usePalette();
  const pct = (r: number) => `${Math.floor(r * 100 + 1e-9)}%`; // 서버가 이미 내림(다 채우기 전엔 100% 아님)
  return (
    <View style={[styles.block, { borderColor: c.line }]}>
      <View style={styles.head}>
        <Text kind="body2" style={styles.grow}>
          {ch.name}
          <Text kind="xs" color="inkSub">
            {`  ${PERIOD_LABEL[ch.period]}`}
          </Text>
        </Text>
        {ch.average !== null ? (
          <Text kind="xs" color="inkSub" num>
            평균 {pct(ch.average)}
          </Text>
        ) : null}
      </View>
      {ch.members.map((m, i) => (
        <View key={`${i}-${m.nickname}`} style={styles.memberRow} accessible accessibilityLabel={`${m.nickname} ${m.state === 'ok' && m.rate !== null ? pct(m.rate) : m.state === 'rest' ? '쉬는 중' : '목표 전'}`}>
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
      ))}
      {!ch.joined ? (
        <Pressable
          onPress={() => router.push({ pathname: '/challenges/new', params: { join: ch.id } })}
          accessibilityRole="button"
          accessibilityLabel={`${ch.name} 같이 하기`}
          style={[styles.joinRow, { backgroundColor: c.soft }]}
        >
          <Text kind="sub" color="accent">
            나도 같이 하기 ›
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  grow: { flex: 1 },
  input: { borderWidth: 1, borderRadius: radius.m, paddingHorizontal: space.m, paddingVertical: space.s, minHeight: 44 },
  joinRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s, borderRadius: radius.m, paddingHorizontal: space.m, minHeight: 44 },
  block: { gap: space.s, borderTopWidth: 1, paddingTop: space.m },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 24 },
  name: { width: 104 },
  pct: { width: 40, textAlign: 'right' },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.s },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  confirm: { gap: space.s },
});
