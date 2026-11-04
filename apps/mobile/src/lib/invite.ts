import { Platform, Share } from 'react-native';

export { parseInviteCode } from './invite-code';

// 초대 링크(#38): <웹 주소>/invite/<코드>?c=<챌린지>. 앱(Expo Go)에서 만들어도 받는 사람은 웹으로 연다 — 지금은 웹앱(10-26).
const WEB_URL = 'https://teum-chi.vercel.app';

export function inviteUrl(code: string, challengeId?: string | null): string {
  const base = Platform.OS === 'web' && typeof location !== 'undefined' ? location.origin : WEB_URL;
  return `${base}/invite/${code}${challengeId ? `?c=${challengeId}` : ''}`;
}

// 대결 초대 링크(#42): <웹 주소>/battle/<12자 코드>. 상대 그룹 주인이 열어 수락
export function battleUrl(code: string): string {
  const base = Platform.OS === 'web' && typeof location !== 'undefined' ? location.origin : WEB_URL;
  return `${base}/battle/${code}`;
}

// 웹은 클립보드에 복사(카톡에 붙여 넣기), 앱은 공유 시트. 실패하면 'failed' — 화면이 링크 글자를 보여 줘 직접 복사하게.
export async function shareInvite(url: string, groupName: string): Promise<'copied' | 'shared' | 'failed'> {
  if (Platform.OS === 'web') {
    try {
      await navigator.clipboard.writeText(url);
      return 'copied';
    } catch {
      return 'failed'; // http(로컬 IP)·권한 거절 — 클립보드는 https 에서만
    }
  }
  try {
    await Share.share({ message: `틈에서 같이 해요 · ${groupName}\n${url}` });
    return 'shared';
  } catch {
    return 'failed';
  }
}
