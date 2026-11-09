export type ErrorText = { title: string; body: string; retry: boolean };

// 불러오기 실패를 원인별 문구로(#145, UI방향 v2 '상태 화면'). '문제가 생겼어요' 같은 뭉뚱그린 말은 안 쓴다 —
// 무슨 일(누구 탓) + 기록은 괜찮은지 + 다시 해 볼 만한지. 서버 메시지(e.message)는 화면에 그대로 내지 않는다.
// ApiError 는 모양(status 숫자)으로 본다 — api.ts 를 값으로 불러오면 node 테스트가 '@/' 별칭에서 멈춘다
export function errorText(e: unknown): ErrorText {
  const status = typeof (e as { status?: unknown } | null)?.status === 'number' ? (e as { status: number }).status : null;
  if (status !== null) {
    if (status >= 500) return { title: '서버가 답을 안 해요', body: '틈 쪽 문제예요. 1~2분 뒤에 다시 해 주세요', retry: true };
    if (status === 403)
      return { title: '볼 수 없는 화면이에요', body: '그룹에서 나갔거나 관리자만 볼 수 있는 곳이에요', retry: false };
    if (status === 404) return { title: '없어졌어요', body: '지워졌거나 주소가 바뀌었어요', retry: false };
    if (status === 401) return { title: '로그인이 풀렸어요', body: '다시 로그인해 주세요. 기록은 그대로 있어요', retry: false };
    return { title: '불러오지 못했어요', body: '잠시 뒤 다시 해 주세요', retry: true };
  }
  // fetch 자체가 실패(TypeError) = 연결 없음 — 남긴 기록은 큐에 있다(lib/records.ts)
  if (e instanceof TypeError)
    return { title: '인터넷이 연결되지 않았어요', body: '연결되면 다시 해 주세요. 기록은 이 폰에 모아 뒀다가 보내요', retry: true };
  return { title: '불러오지 못했어요', body: '잠시 뒤 다시 해 주세요', retry: true };
}
