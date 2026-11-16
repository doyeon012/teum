// 설정 › 생활 유형 — 페이지 대신 시트(11-13 #165 도연 '아래 공간이 남는데 전체 페이지를 써야 하나'). 처음 설정은 2번 페이지 그대로.
// 칩 · 맨 끝 '직접 입력'(켜면 한 칸) · 저장. 예전에 고른 값(육아)은 칩에 없지만 지우지 않고 같이 저장한다.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CustomTypeInput } from '@/components/custom-type';
import { Button, Chip, Sheet, Warn } from '@/components/ui';
import { ApiError, patchMe } from '@/lib/api';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { USER_TYPE_OPTIONS, type UserType } from '@/lib/user-types';

export function TypesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { me, refresh } = useSession();
  // 닫혀 있는 동안은 그리지 않는다 — 열 때마다 지금 값으로 시작
  if (!open || !me) return null;
  return (
    <Body
      me={{ types: (me.types ?? []) as UserType[], custom: me.customType ?? null }}
      onClose={onClose}
      refresh={refresh}
    />
  );
}

function Body({
  me,
  onClose,
  refresh,
}: {
  me: { types: UserType[]; custom: string | null };
  onClose: () => void;
  refresh: () => Promise<unknown>;
}) {
  const [picked, setPicked] = useState<UserType[]>(me.types);
  const [custom, setCustom] = useState(me.custom ?? '');
  const hasCustom = picked.includes('custom');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = (k: UserType) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await patchMe({ types: picked, customType: hasCustom ? custom.trim() : null });
      await refresh();
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '저장 실패');
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="생활 유형"
      footer={
        <Button onPress={() => void save()} busy={busy} disabled={hasCustom && !custom.trim()}>
          저장
        </Button>
      }
    >
      <View style={styles.chips}>
        {USER_TYPE_OPTIONS.map((o) => (
          <Chip key={o.key} label={o.label} on={picked.includes(o.key)} onPress={() => toggle(o.key)} />
        ))}
        <Chip label="직접 입력" on={hasCustom} onPress={() => toggle('custom')} />
      </View>
      {hasCustom ? <CustomTypeInput value={custom} onChange={setCustom} /> : null}
      {error ? <Warn>{error}</Warn> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, paddingVertical: space.s },
});
