import { kstToday } from './challenge-draft.ts';

// 관리자 26번 표시 규칙. 화면 밖에 둬서 단위 테스트로 본다.

// 마지막 접속은 하루 1번만 갱신돼서 날짜 단위로만 말한다(스토리보드 26 상태).
export function lastSeenKo(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '접속 없음';
  const days = Math.round(
    (Date.parse(`${kstToday(now)}T00:00:00Z`) - Date.parse(`${kstToday(new Date(iso))}T00:00:00Z`)) / 86_400_000,
  );
  if (days <= 0) return '오늘';
  if (days === 1) return '어제';
  return `${days}일 전`;
}

// "10/22" (KST)
export function mdKo(iso: string): string {
  const [, m, d] = kstToday(new Date(iso)).split('-');
  return `${Number(m)}/${Number(d)}`;
}

const CRON_NAME: Record<string, string> = { finalize_week: '주·달 확정', cleanup: '정리', dispatch: '알림 발송' };

// 크론 카드 한 줄: "주·달 확정 · 10/26 12:05 · 정상" / "… · 실패" / "… · 아직 안 돌았어요"
export function cronLine(c: {
  name: string;
  lastRunAt?: string | null;
  lastOk?: boolean | null;
  warn: boolean;
}): string {
  const name = CRON_NAME[c.name] ?? c.name;
  if (!c.lastRunAt) return `${name} · 아직 안 돌았어요`;
  const t = new Date(c.lastRunAt);
  const hm = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(t);
  const state = c.lastOk === false ? '실패' : c.warn ? '한 주 넘게 안 돎' : '정상';
  return `${name} · ${mdKo(c.lastRunAt)} ${hm} · ${state}`;
}
