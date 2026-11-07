// 18 설정 — 처음 한 번 정한 것(유형·시간표)을 나중에 고치는 곳. 자주 오지 않아 목록 하나로 끝낸다(스토리보드 18번).
// GET /me(세션) + GET /timetables. 알림·카테고리·그룹 칸은 그 이슈(③·⑤·'카테고리')에서 채운다. 시간표 여러 개 관리는 3번 목록(#32).
import { Redirect, router, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Chip, Loading, Pressable, Text, Warn } from '@/components/ui';
import {
  ApiError,
  createLinkCode,
  deleteMe,
  deleteTimetable,
  getNotificationPrefs,
  getTimetables,
  logoutAll,
  patchMe,
} from '@/lib/api';
import { prefsSummary } from '@/lib/notify';
import { useSession } from '@/lib/session';
import { radius, space } from '@/lib/theme';
import { useTheme } from '@/lib/theme-context';
import { THEME_PREFS } from '@/lib/theme-store';
import { useApi } from '@/lib/use-api';
import { usePalette } from '@/lib/use-palette';
import { USER_TYPE_OPTIONS } from '@/lib/user-types';

type Confirm = 'timetable' | 'logoutAll' | 'withdraw' | null;

export default function SettingsScreen() {
  const c = usePalette();
  const { me, signOut, refresh } = useSession();
  const { pref, setPref } = useTheme();
  const timetables = useApi((signal) => getTimetables(signal));
  const notifyPrefs = useApi((signal) => getNotificationPrefs(signal)); // 알림 요약(#28) — 실패하면 '…'
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 3번에서 고치고 돌아오면 다시 불러온다 — 블록이 바뀌면 새 id 라, 옛 목록으로 '지우기'를 누르면 404(리뷰 10-24). 처음 포커스는 useApi 가 이미 불렀다
  const focused = useRef(false);
  const { reload } = timetables;
  useFocusEffect(
    useCallback(() => {
      if (focused.current) reload();
      focused.current = true;
    }, [reload]),
  );

  // 웹에서 로그아웃 상태로 /settings 를 바로 열면(401) 1번으로(week.tsx 와 같은 규칙)
  if (timetables.error instanceof ApiError && timetables.error.status === 401) {
    return <Redirect href="/" />;
  }
  if (!me || (!timetables.data && !timetables.error)) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <View style={styles.pad}>
          <Loading error={timetables.error} onRetry={timetables.reload} />
        </View>
      </SafeAreaView>
    );
  }

  const typeText =
    me.types && me.types.length > 0
      ? me.types
          .map((k) => (k === 'custom' ? me.customType : USER_TYPE_OPTIONS.find((o) => o.key === k)?.label))
          .filter(Boolean)
          .join(' · ')
      : '유형을 안 골랐어요';
  const current = timetables.data?.find((t) => t.isDefault) ?? timetables.data?.[0];
  const count = timetables.data?.length ?? 0;

  const leave = () => {
    signOut();
    router.replace('/');
  };

  // 확인이 필요한 세 가지는 화면 안에서 한 번 더 묻고 실행한다(브라우저 confirm 창 X)
  const run = async (what: Exclude<Confirm, null>) => {
    setBusy(true);
    setError(null);
    try {
      if (what === 'timetable') {
        if (current) await deleteTimetable(current.id);
        await refresh(); // hasTimetable=false → 1번이 3번으로 보낸다
        router.replace('/');
        return;
      }
      if (what === 'logoutAll') await logoutAll();
      if (what === 'withdraw') await deleteMe();
      leave();
    } catch (e) {
      // 토큰이 이미 끊긴 뒤의 401 은 그냥 나간 것으로
      if (e instanceof ApiError && e.status === 401) return leave();
      setError(e instanceof ApiError ? e.message : '잠시 문제가 생겼어요. 다시 시도해 주세요');
      setBusy(false);
      setConfirm(null);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={styles.pad}>
        <Text kind="title">설정</Text>

        {/* 1 내 정보 + 유형. 이름·이메일은 구글 것 그대로(수정 없음). 닉네임·순위 나오기는 여기서 고친다(PATCH /me — 그룹·순위에 보이는 이름, 11-07 #88) */}
        <Section title="내 정보">
          <Text kind="strong">{me.name ?? '이름 없음'}</Text>
          <Text kind="sub" color="inkSub">
            구글 · {me.email ?? ''}
          </Text>
          <NicknameEdit nickname={me.nickname} hideFromRanking={me.hideFromRanking} onSaved={refresh} />
          <Row label="유형" value={typeText} onPress={() => router.push('/types')} hint="유형 바꾸기" />
        </Section>

        {/* 2 내 시간표 → 3번. 바꾸면 다음 주부터 */}
        <Section title="내 시간표">
          <Row
            label="기본"
            value={current ? `${current.name}${count > 1 ? ` · 저장된 시간표 ${count}개` : ''}` : '없음'}
            onPress={() => router.push('/timetable')}
            hint="시간표 고치기·여러 개 관리"
          />
          <Text kind="xs" color="inkSub">
            바꾸면 다음 주부터 반영돼요. 이번 주만 바꾸려면 이번 주 탭에서요.
          </Text>
          {/* 하나뿐일 때만 여기서 지움 — 여러 개면 기본은 못 지워서(서버 409) 내 시간표 목록에서 다른 걸 지운다(#32) */}
          {current && count === 1 ? (
            confirm === 'timetable' ? (
              <ConfirmBox
                text="시간표를 지우면 이번 주 틈만 남고, 바로 새 시간표를 넣는 화면으로 가요"
                yes="지우고 새로 넣기"
                busy={busy}
                onYes={() => void run('timetable')}
                onNo={() => setConfirm(null)}
              />
            ) : (
              <Button kind="text" onPress={() => setConfirm('timetable')} disabled={busy}>
                시간표 지우기
              </Button>
            )
          ) : null}
        </Section>

        {/* 알림(#28) — 5개 요약, 누르면 알림 화면(5·22번 겸) */}
        <Section title="알림">
          <Row
            label="알림"
            value={notifyPrefs.data ? prefsSummary(notifyPrefs.data.prefs) : '…'}
            onPress={() => router.push('/notify')}
            hint="알림 켜기·시각 바꾸기"
          />
          <Text kind="xs" color="inkSub">
            {Platform.OS === 'web'
              ? '알림은 앱에서만 와요'
              : notifyPrefs.data?.devices
                ? '이 계정 기기로 알림을 받아요'
                : '아직 알림을 받을 기기가 없어요 — 눌러서 켜요'}
          </Text>
        </Section>

        {/* 3 화면 테마 — 이 기기에만 */}
        <Section title="화면">
          <View style={styles.chips} accessibilityRole="radiogroup">
            {THEME_PREFS.map((t) => (
              <Chip key={t.key} label={t.label} on={pref === t.key} onPress={() => setPref(t.key)} />
            ))}
          </View>
          <Text kind="xs" color="inkSub">
            자동은 기기 설정을 따라요. 이 기기에만 저장돼요.
          </Text>
        </Section>

        {/* 4 카테고리 · 문의하기(25) · 관리자(26 → 위 탭으로 27 · 29) */}
        <Section title="더">
          <Row
            label="카테고리"
            value="대분류 › 소분류"
            onPress={() => router.push('/categories')}
            hint="카테고리 고치기"
          />
          <Row label="문의하기" value="내 문의" onPress={() => router.push('/inquiry')} hint="문의하기 열기" />
          {Platform.OS === 'web' ? <LinkCodeRow /> : null}
          {me.role === 'admin' ? (
            <Row
              label="관리자"
              value="사용자 · 문의 · 로그인"
              onPress={() => router.push('/admin/users')}
              hint="관리자 화면 열기"
            />
          ) : null}
        </Section>

        {/* 7 로그아웃 · 모든 기기 · 탈퇴 */}
        <Section title="계정">
          <Button kind="secondary" onPress={leave} disabled={busy}>
            로그아웃
          </Button>
          {confirm === 'logoutAll' ? (
            <ConfirmBox
              text="다른 기기의 로그인도 전부 풀려요. 이 기기도 다시 로그인해요"
              yes="모든 기기에서 로그아웃"
              busy={busy}
              onYes={() => void run('logoutAll')}
              onNo={() => setConfirm(null)}
            />
          ) : (
            <Button kind="text" onPress={() => setConfirm('logoutAll')} disabled={busy}>
              모든 기기에서 로그아웃
            </Button>
          )}
          {confirm === 'withdraw' ? (
            <ConfirmBox
              text="이름·이메일, 기록, 시간표 일정, 카테고리가 지워지고 그룹에서도 나가요. 같은 구글 계정으로는 다시 못 들어와요. 지난 주들의 확정된 숫자만 이름 없이 남고, 로그인 기록은 90일 뒤 지워져요"
              yes="탈퇴하기"
              busy={busy}
              onYes={() => void run('withdraw')}
              onNo={() => setConfirm(null)}
            />
          ) : (
            <Button kind="text" onPress={() => setConfirm('withdraw')} disabled={busy}>
              탈퇴
            </Button>
          )}
        </Section>

        <View accessibilityLiveRegion="polite" aria-live="polite">
          {error ? <Warn>{error}</Warn> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// 닉네임(2~12자, 겹치면 409 NICKNAME_TAKEN) · 순위에 나오기. 저장하면 세션 me 를 다시 불러온다
function NicknameEdit({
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
        <Row
          label="닉네임"
          value={nickname}
          onPress={() => {
            setName(nickname);
            setErr(null);
            setOpen(true);
          }}
          hint="닉네임 고치기"
        />
        <View style={styles.chips}>
          <Chip
            label="순위에 나오기"
            on={!hideFromRanking}
            onPress={() => void save({ hideFromRanking: !hideFromRanking })}
          />
        </View>
        <Text kind="xs" color="inkSub">
          그룹·순위에서 이 이름으로 보여요.{hideFromRanking ? ' 지금은 순위에 안 나와요(나에게만 보임)' : ''}
        </Text>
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <Text kind="xs" color="inkSub">
        {title}
      </Text>
      {children}
    </Card>
  );
}

// 한 줄: 이름 · 값 · ›. onPress 가 없으면 자리만(눌리지 않음, 흐리게)
function Row({ label, value, onPress, hint }: { label: string; value: string; onPress?: () => void; hint: string }) {
  const c = usePalette();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${value}, ${hint}`}
      accessibilityState={{ disabled: !onPress }}
      style={[styles.row, { borderTopColor: c.line }]}
    >
      <Text style={styles.rowLabel}>{label}</Text>
      <Text color="inkSub" style={styles.rowValue} numberOfLines={1}>
        {value}
      </Text>
      <Text color={onPress ? 'accent' : 'inkSub'} aria-hidden>
        ›
      </Text>
    </Pressable>
  );
}

// 웹 전용: Expo Go 앱에 같은 계정으로 들어갈 8자리 코드(#81). 5분, 한 번만 — 새로 받으면 앞 코드는 무효.
function LinkCodeRow() {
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
      <Row
        label="앱에 연결"
        value={link ? '새 코드 받기' : '코드 받기'}
        onPress={() => void issue()}
        hint="폰 앱에 넣을 코드 만들기"
      />
      {link ? (
        <View style={[styles.confirm, { backgroundColor: c.soft }]} accessibilityLiveRegion="polite" aria-live="polite">
          <Text kind="title" num selectable>
            {link.code}
          </Text>
          <Text kind="xs" color="inkSub">
            {link.until}까지 폰 앱(Expo Go) 첫 화면에 넣어 주세요. 한 번만 쓸 수 있어요.
          </Text>
        </View>
      ) : null}
      {err ? <Warn>{err}</Warn> : null}
    </>
  );
}

function ConfirmBox({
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
  screen: { flex: 1 },
  pad: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.xl, gap: space.m },
  gapTop: { marginTop: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 48,
    marginTop: space.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: space.s,
  },
  rowLabel: { width: 64 },
  rowValue: { flex: 1, textAlign: 'right' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  confirm: { borderRadius: radius.m, padding: space.m, gap: space.s },
  confirmRow: { flexDirection: 'row', gap: space.s },
  grow: { flex: 1 },
  input: {
    borderWidth: 1,
    borderRadius: radius.m,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    minHeight: 44,
    marginBottom: space.xs,
  },
});
