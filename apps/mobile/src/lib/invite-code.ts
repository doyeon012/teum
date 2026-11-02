// 초대 링크의 코드 — base32 10자(서버 groups.controller parseCode 와 같음). 소문자·앞뒤 공백은 받는다. 모양이 아니면 null(서버에 안 물어봄).
// react-native 를 안 불러 node --test 로 바로 돈다.
export function parseInviteCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  return /^[A-Z2-7]{10}$/.test(code) ? code : null;
}
