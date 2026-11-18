// 12번 그룹 탭의 '내 그룹'(#38): 그룹마다 이름·멤버·초대 링크 복사, 아직 안 들어간 그룹 챌린지 '같이 하기', 이 그룹 챌린지 만들기.
// #39: 그룹 챌린지마다 멤버 진행(이름순, 순위 없음)과 평균. 쉬는 사람 '—', 목표 전 '목표 전'.
// #41: 카드 아래 '그룹 나가기'(확인 한 번) — 그룹 일은 카드 한곳에(설정 화면 대신, 11-02).
// #40: 카드 맨 위 받은 응원(최근 3줄), 멤버 줄(나 말고) 아래 이모지 4개 — 같은 것 하루 한 번, 댓글 없음. 링크 다시 만들기는 주인만(그룹 카드 안 — 그룹 일은 한곳에, 11-02 결정).
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { BattleSection } from '@/components/battle-section';
import { CheerRow } from '@/components/cheer-row';
import { LeagueRows, peopleOf } from '@/components/league';
import { Button, Card, Dialog, ListRow, ProgressBar, Pressable, ScreenHeader, Sheet, Text } from '@/components/ui';
import {
  ApiError,
  createGroup,
  type Group,
  type GroupChallenge,
  type Ranking,
  leaveGroup,
  regenerateInviteCode,
} from '@/lib/api';
import { inviteUrl, shareInvite } from '@/lib/invite';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

const NAME_MAX = 20; // 서버 ck_groups_name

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

// 그룹 화면 본문(11-18 시안 — 도연 '위에서 아래로 그냥 펼쳐지기만 · 어떻게 쓰는지 모르겠어').
// 머리(이름 · 초대 · ⋯) → 큰 숫자 하나(이번 주 그룹 챌린지 평균 %) → 받은 응원 한 줄(누르면 펼침) → 세 칸(순위 · 챌린지 · 대결) 중 하나만.
// 링크 다시 만들기 · 그룹 나가기는 ⋯ 시트로(맨 아래 글자 버튼이었음).
type Tab = 'rank' | 'ch' | 'battle';
const TABS: [Tab, string][] = [
  ['rank', '순위'],
  ['ch', '챌린지'],
  ['battle', '대결'],
];
const pct0 = (r: number) => `${Math.floor(r * 100 + 1e-9)}%`; // 서버가 이미 내림(다 채우기 전엔 100% 아님)

export function GroupCard({
  group,
  rank,
  onChanged,
  onGrow,
}: {
  group: Group;
  rank: Ranking | null; // 그룹 안 순위(GET /rankings scope=group) — 불러오는 중이면 null
  onChanged: () => void;
  onGrow?: () => void; // 대결 신청 칸이 펼쳐짐 — 화면이 아래로 내린다
}) {
  const c = usePalette();
  const [tab, setTab] = useState<Tab>('rank');
  const [note, setNote] = useState<string | null>(null); // 복사 결과 한 줄
  const [shownUrl, setShownUrl] = useState<string | null>(null); // 복사 실패 땐 링크 글자를 보여 줌
  const [more, setMore] = useState(false); // ⋯ 시트
  const [cheersOpen, setCheersOpen] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [busy, setBusy] = useState(false);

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
      onChanged(); // 목록에서 빠지고, 화면은 그룹 탭으로
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : '나가기 실패');
      setBusy(false);
    }
  };
  const alone = group.members.length === 1;
  // 큰 숫자 = 이번 주 그룹 챌린지 평균(주 챌린지들의 평균을 다시 평균). 평균이 없으면(챌린지 없음 · 혼자) 사람 수
  const avgs = group.challenges
    .filter((ch) => ch.period === 'week' && ch.average !== null)
    .map((ch) => ch.average as number);
  const avg = avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null;
  const hasWeek = group.challenges.some((ch) => ch.period === 'week');

  return (
    <View style={styles.card}>
      <ScreenHeader
        title={group.name}
        back={{ fallback: '/groups' }}
        right={
          <View style={styles.headBtns}>
            {/* 혼자면 초대가 다음 할 일이라 진한 버튼(11-13 시안 8) */}
            <Button kind={alone ? 'primary' : 'secondary'} tiny onPress={() => void copy()}>
              초대
            </Button>
            <Pressable
              onPress={() => setMore(true)}
              accessibilityRole="button"
              accessibilityLabel="더 보기"
              hitSlop={6}
              style={[styles.moreBtn, { backgroundColor: c.soft }]}
            >
              <Svg width={16} height={4} viewBox="0 0 16 4" aria-hidden>
                <Circle cx={2} cy={2} r={1.6} fill={c.ink} />
                <Circle cx={8} cy={2} r={1.6} fill={c.ink} />
                <Circle cx={14} cy={2} r={1.6} fill={c.ink} />
              </Svg>
            </Pressable>
          </View>
        }
      />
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

      <View style={styles.hero}>
        <Text kind="sub" color="inkSub" num>
          {avg !== null ? `이번 주 우리 그룹 · ${group.members.length}명` : '이번 주 우리 그룹'}
        </Text>
        <Text num style={styles.heroBig} accessibilityRole="header">
          {avg !== null ? pct0(avg) : `${group.members.length}명`}
        </Text>
        <Text kind="sub" color="inkSub">
          {avg !== null
            ? '그룹 챌린지 평균 · 일요일 밤 마감'
            : hasWeek
              ? '이번 주 그룹 챌린지 평균 아직 없음'
              : '그룹 챌린지 없음'}
        </Text>
      </View>

      {/* 받은 응원(#40) — 한 줄(개수 + 이모지), 누르면 최근 3줄 */}
      {group.cheers.length ? (
        <Card style={styles.cheers}>
          <Pressable
            onPress={() => setCheersOpen((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: cheersOpen }}
            accessibilityLabel={`받은 응원 ${group.cheers.length}개`}
            style={styles.cheerHead}
          >
            <Text kind="row" num style={styles.grow}>
              {`받은 응원 ${group.cheers.length}`}
            </Text>
            <Text kind="body">
              {group.cheers
                .slice(0, 3)
                .map((x) => x.emoji)
                .join('')}
            </Text>
            <Chevron open={cheersOpen} />
          </Pressable>
          {cheersOpen
            ? group.cheers.slice(0, 3).map((x, i) => (
                <Text key={i} kind="sub" numberOfLines={1}>
                  {x.emoji} {x.fromNickname}
                  <Text kind="xs" color="inkSub">
                    {` · ${x.challengeName} · ${dayKo(x.onDate)}`}
                  </Text>
                </Text>
              ))
            : null}
        </Card>
      ) : null}

      {/* 세 칸 — 한 번에 하나만 */}
      <View style={[styles.seg, { backgroundColor: c.surface }]} accessibilityRole="tablist">
        {TABS.map(([k, label]) => {
          const on = tab === k;
          return (
            <Pressable
              key={k}
              onPress={() => setTab(k)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[styles.segCell, on && { backgroundColor: c.track }]}
            >
              <Text kind="sub" color={on ? 'ink' : 'inkSub'} style={on && styles.bold}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'rank' ? (
        <Card style={styles.listCard}>
          {!rank ? (
            <Text kind="sub" color="inkSub" style={styles.padV}>
              불러오는 중
            </Text>
          ) : peopleOf(rank) < 2 ? (
            <Text kind="sub" color="inkSub" style={styles.padV}>
              혼자 · 초대하면 순위가 생김
            </Text>
          ) : (
            <LeagueRows data={rank} all cheer />
          )}
        </Card>
      ) : null}

      {tab === 'ch' ? (
        <>
          {group.challenges.length ? (
            <Card style={styles.listCard}>
              {group.challenges.map((ch, i) => (
                <ChallengeProgress key={ch.id} ch={ch} first={i === 0} startOpen={group.challenges.length === 1} />
              ))}
            </Card>
          ) : null}
          <Button
            kind="text"
            small
            onPress={() => router.push({ pathname: '/challenges/new', params: { groupId: group.id } } as Href)}
            style={styles.center}
          >
            + 그룹 챌린지 만들기
          </Button>
        </>
      ) : null}

      {tab === 'battle' ? <BattleSection group={group} onGrow={onGrow} /> : null}

      <Sheet open={more} onClose={() => setMore(false)} title={group.name}>
        <View>
          {group.isOwner ? (
            <ListRow
              first
              title="초대 링크 다시 만들기"
              onPress={() => {
                setMore(false);
                setConfirmNew(true);
              }}
            />
          ) : null}
          <ListRow
            first={!group.isOwner}
            title="그룹 나가기"
            onPress={() => {
              setMore(false);
              setConfirmLeave(true);
            }}
          />
        </View>
      </Sheet>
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

function Chevron({ open }: { open: boolean }) {
  const c = usePalette();
  return (
    <Svg width={14} height={14} viewBox="0 0 20 20" fill="none" aria-hidden>
      <Path
        d={open ? 'M5 12.5 10 7.5l5 5' : 'M5 7.5l5 5 5-5'}
        stroke={c.inkSub}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

// 그룹 챌린지 하나: 머리 = 이름 · '매주 · 평균 41%'(2명 이상) — 누르면 멤버 줄(진행 바 + 응원). 하나뿐이면 펼친 채.
// 안 들어갔으면 '같이 하기 ›'(누르면 13번 참여 모드). 목표를 아직 안 정한 사람은 '목표 안 정함'(전엔 '목표 전' — 도연 '이게 뭐야').
function ChallengeProgress({ ch, first, startOpen }: { ch: GroupChallenge; first: boolean; startOpen: boolean }) {
  const c = usePalette();
  const [open, setOpen] = useState(startOpen);
  const mine = ch.members.find((m) => m.isMe);
  const period = ch.period === 'week' ? '매주' : '매달';
  const summary =
    ch.average !== null
      ? `${period} · 평균 ${pct0(ch.average)}`
      : mine?.state === 'ok' && mine.rate !== null
        ? `${period} · 나 ${pct0(mine.rate)}`
        : `${period} · ${ch.members.length}명`;
  return (
    <View style={[styles.block, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${ch.name}, ${summary}, ${open ? '접기' : '멤버 보기'}`}
        style={styles.head}
      >
        <Text kind="body2" style={styles.grow} numberOfLines={1}>
          {ch.name}
        </Text>
        <Text kind="sub" color="inkSub" num>
          {summary}
        </Text>
        <Chevron open={open} />
      </Pressable>
      {(open ? ch.members : []).map((m, i) => (
        <View key={`${i}-${m.nickname}`} style={styles.member}>
          <View
            style={styles.memberRow}
            accessible
            accessibilityLabel={`${m.nickname} ${m.state === 'ok' && m.rate !== null ? pct0(m.rate) : m.state === 'rest' ? '쉬는 중' : '목표 안 정함'}`}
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
                  {pct0(m.rate)}
                </Text>
              </>
            ) : (
              <Text kind="xs" color="inkSub" style={styles.grow}>
                {m.state === 'rest' ? '쉬는 중' : '목표 안 정함'}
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

const styles = StyleSheet.create({
  card: { gap: space.m },
  headBtns: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  moreBtn: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  hero: { paddingHorizontal: 4, paddingTop: space.s },
  heroBig: { fontSize: 40, lineHeight: 48, fontWeight: '800' },
  cheers: { gap: 4, paddingVertical: 4 },
  cheerHead: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 44 },
  seg: { flexDirection: 'row', padding: 3, borderRadius: 10 },
  segCell: { flex: 1, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '700' },
  listCard: { paddingVertical: space.xs, gap: 0 },
  padV: { paddingVertical: space.m },
  center: { alignSelf: 'center' },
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
  block: { gap: space.s, paddingVertical: space.s },
  member: { gap: space.xs },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 22 },
  name: { width: 88 },
  pct: { width: 36, textAlign: 'right' },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.s, flexWrap: 'wrap' },
});
