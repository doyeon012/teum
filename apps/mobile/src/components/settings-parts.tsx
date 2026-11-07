// 설정·계정 화면이 같이 쓰는 조각(#131): 상자 없는 칸(Section) · 닉네임·순위에 나오기 · 앱에 연결 코드 · 한 번 더 묻기.
import { type ReactNode, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Chip, ListRow, Text, Warn } from '@/components/ui';
import { ApiError, createLinkCode, patchMe } from '@/lib/api';
import { radius, space } from '@/lib/theme';
import { usePalette } from '@/lib/use-palette';

// 토스식 칸: 상자·테두리 없이 바탕 위에 칸 이름(작게) + 목록 줄. 칸 사이는 여백만(11-07 도연 "상자들이 촌스러움")
export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? (
        <Text kind="sub" color="inkSub" style={styles.sectionTitle}>
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

// 닉네임(2~12자, 겹치면 409 NICKNAME_TAKEN) · 순위에 나오기. 저장하면 세션 me 를 다시 불러온다
export function NicknameEdit({
  nickname,
  hideFromRanking,
  onSaved,
}: {
  nickname: string;
  hideFromRanking: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(nickname);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const trimmed = name.trim();
  const valid = trimmed.length >= 2 && trimmed.length <= 12;

  const save = async (body: { nickname?: string; hideFromRanking?: boolean }) => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      await patchMe(body);
      await onSaved();
      setOpen(false);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '저장하지 못했어요');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <>
        <ListRow
          first
          title="닉네임"
          right={nickname}
          onPress={() => {
            setName(nickname);
            setErr(null);
            setOpen(true);
          }}
          a11y={`닉네임 ${nickname}, 고치기`}
        />
        <View style={[styles.themeRow, { borderTopColor: c.line }]}>
          <Text kind="strong" style={styles.grow}>
            순위에 나오기
          </Text>
          <Chip
            label={hideFromRanking ? '꺼짐' : '켜짐'}
            on={!hideFromRanking}
            onPress={() => void save({ hideFromRanking: !hideFromRanking })}
            accessibilityLabel={`순위에 나오기 ${hideFromRanking ? '꺼짐' : '켜짐'}, 바꾸기`}
          />
        </View>
        {err ? (
          <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
            {err}
          </Text>
        ) : null}
      </>
    );
  }
  return (
    <View style={styles.gapTop}>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="2~12자"
        placeholderTextColor={c.inkSub}
        maxLength={12}
        autoFocus
        autoComplete="off"
        autoCorrect={false}
        returnKeyType="done"
        onSubmitEditing={() => valid && void save({ nickname: trimmed })}
        accessibilityLabel="닉네임"
        style={[styles.input, { borderColor: c.line, color: c.ink, backgroundColor: c.bg }]}
      />
      <Text kind="xs" color="inkSub" accessibilityLiveRegion="polite">
        {err ?? '2~12자, 다른 사람과 겹치면 안 돼요'}
      </Text>
      <View style={styles.confirmRow}>
        <Button kind="text" onPress={() => setOpen(false)} disabled={busy}>
          취소
        </Button>
        <Button
          onPress={() => void save({ nickname: trimmed })}
          busy={busy}
          disabled={!valid || trimmed === nickname}
        >
          저장
        </Button>
      </View>
    </View>
  );
}

// 웹 전용: Expo Go 앱에 같은 계정으로 들어갈 8자리 코드(#81). 5분, 한 번만 — 새로 받으면 앞 코드는 무효.
export function LinkCodeRow() {
  const c = usePalette();
  const [link, setLink] = useState<{ code: string; until: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const issue = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await createLinkCode();
      const t = new Date(r.expiresAt);
      setLink({
        code: `${r.code.slice(0, 4)} ${r.code.slice(4)}`,
        until: `${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`,
      });
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : '코드를 만들지 못했어요');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <ListRow title="앱에 연결" right={link ? '새 코드' : '코드 받기'} onPress={() => void issue()} />
      {link ? (
        <View style={[styles.confirm, { backgroundColor: c.soft }]} accessibilityLiveRegion="polite" aria-live="polite">
          <Text kind="title" num selectable>
            {link.code}
          </Text>
          <Text kind="xs" color="inkSub">
            {link.until}까지 폰 앱 첫 화면에 넣어 주세요. 한 번만 돼요
          </Text>
        </View>
      ) : null}
      {err ? <Warn>{err}</Warn> : null}
    </>
  );
}

export function ConfirmBox({
  text,
  yes,
  busy,
  onYes,
  onNo,
}: {
  text: string;
  yes: string;
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  const c = usePalette();
  return (
    <View style={[styles.confirm, { backgroundColor: c.soft }]} accessibilityLiveRegion="polite" aria-live="polite">
      <Text kind="sub">{text}</Text>
      <View style={styles.confirmRow}>
        <Button kind="text" onPress={onNo} disabled={busy} style={styles.grow}>
          취소
        </Button>
        <Button kind="secondary" onPress={onYes} busy={busy} style={styles.grow}>
          {yes}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 0 },
  sectionTitle: { marginBottom: 2 },
  gapTop: { marginTop: space.xs },
  confirm: { borderRadius: radius.m, padding: space.m, gap: space.s, marginVertical: space.xs },
  confirmRow: { flexDirection: 'row', gap: space.s },
  grow: { flex: 1 },
  themeRow: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 46, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: space.s },
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    minHeight: 44,
    marginBottom: space.xs,
    fontSize: 16, // 16 아래면 iOS 사파리가 확대
  },
});
