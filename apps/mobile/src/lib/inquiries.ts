// 문의 25번(사용자) · 27번(관리자) 표시 규칙. 화면 밖에 둬서 단위 테스트로 본다.

export type InquiryKind = 'bug' | 'idea' | 'other';
export type InquiryStatus = 'open' | 'answered' | 'closed';

export const KINDS: { key: InquiryKind; label: string }[] = [
  { key: 'bug', label: '오류' },
  { key: 'idea', label: '제안' },
  { key: 'other', label: '기타' },
];

export const kindLabel = (k: InquiryKind) => KINDS.find((x) => x.key === k)?.label ?? k;

export const BODY_MAX = 2000;
const ISSUE_BODY_MAX = 600;

// 사용자 쪽 상태 한 마디. 답 없이 닫힌 건 '확인했어요'(아직 기다리는 것처럼 보이지 않게, 10-26).
export function statusKo(i: { status: InquiryStatus; answer?: string | null }): string {
  if (i.answer) return '답변 완료';
  return i.status === 'closed' ? '확인' : '접수';
}

// "2시간 전" · "3일 전" · 일주일 넘으면 "10/14"
export function agoKo(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const min = Math.floor((now.getTime() - d.getTime()) / 60_000);
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  if (min < 24 * 60) return `${Math.floor(min / 60)}시간 전`;
  if (min < 7 * 24 * 60) return `${Math.floor(min / (24 * 60))}일 전`;
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

const CLIENT: Record<string, string> = { ios: 'iOS 앱', android: '안드로이드 앱', web: '웹' };

// 관리자 27번 "앱 1.0.3 · iOS Safari" — 기기는 X-Client, 브라우저는 User-Agent 에서 이름만.
export function deviceKo(client: string | null | undefined, ua: string | null | undefined): string {
  const parts: string[] = [];
  if (client) {
    const [kind, ver] = client.split('/');
    parts.push(`${CLIENT[kind!] ?? kind}${ver ? ` ${ver}` : ''}`);
  }
  const b = browserOf(ua ?? '');
  if (b) parts.push(b);
  return parts.join(' · ') || '기기 모름';
}

function browserOf(ua: string): string | null {
  if (!ua) return null;
  const os = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? '안드로이드'
      : /Mac OS X/.test(ua)
        ? 'Mac'
        : /Windows/.test(ua)
          ? 'Windows'
          : '';
  const name = /KAKAOTALK/i.test(ua)
    ? '카카오톡'
    : /SamsungBrowser/.test(ua)
      ? '삼성 인터넷'
      : /Edg\//.test(ua)
        ? 'Edge'
        : /CriOS|Chrome\//.test(ua)
          ? 'Chrome'
          : /FxiOS|Firefox\//.test(ua)
            ? 'Firefox'
            : /Safari\//.test(ua)
              ? 'Safari'
              : '';
  return [os, name].filter(Boolean).join(' ') || null;
}

// 버그 문의를 GitHub 새 이슈 화면으로(자동 생성 아님 — 화면만 열고 관리자가 다듬어 올린다). 보낸 사람은 안 넣는다.
export function githubIssueUrl(i: { body: string; client?: string | null; userAgent?: string | null }): string {
  const firstLine = i.body.split('\n')[0]!.slice(0, 60);
  // 주소가 8KB 를 넘으면 GitHub 이 거절한다 — 한글은 글자당 9바이트라 본문은 600자까지(리뷰 10-26)
  const quoted = i.body.length > ISSUE_BODY_MAX ? `${i.body.slice(0, ISSUE_BODY_MAX)}…(문의에서 이어짐)` : i.body;
  const body = `문의에서 옮김\n\n> ${quoted.replace(/\n/g, '\n> ')}\n\n기기: ${deviceKo(i.client, i.userAgent)}`;
  return `https://github.com/doyeon012/teum/issues/new?title=${encodeURIComponent(firstLine)}&body=${encodeURIComponent(body)}&labels=bug`;
}
