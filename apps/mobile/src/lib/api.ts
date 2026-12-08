// 타입은 apps/api 의 OpenAPI 문서에서 생성한다 (npm run gen:api → src/api/schema.d.ts).
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type { components } from '@/api/schema';
import { authLost, loadToken, saveToken } from '@/lib/session-store';

const ENV_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
// 폰(Expo Go)에선 localhost 가 폰 자신이라 안 닿는다 — 개발 서버를 연 맥의 주소(hostUri '192.168.x.x:8081')로 바꿔 같은 포트로(#81).
const devHost = Platform.OS === 'web' ? null : Constants.expoConfig?.hostUri?.split(':')[0];
const BASE_URL = devHost ? ENV_URL.replace(/\/\/(localhost|127\.0\.0\.1)(?=[:/]|$)/, `//${devHost}`) : ENV_URL;
// 요청마다 X-Client: ios|android|web/<버전>(API 1장 — 로그인 기록·문의의 기기 표시).
const CLIENT = `${Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web'}/${Constants.expoConfig?.version ?? '0'}`;

export type Health = components['schemas']['HealthDto'];
export type Me = components['schemas']['MeDto'];
export type LoginResult = components['schemas']['LoginResponseDto'];
export type UpdateMe = components['schemas']['UpdateMeDto'];
export type Timetable = components['schemas']['TimetableDto'];
export type BlockInput = components['schemas']['BlockInput'];
export type Gap = components['schemas']['GapDto'];
export type Week = components['schemas']['WeekDto'];
export type GapPiece = components['schemas']['GapPieceDto'];
export type WeekException = components['schemas']['WeekExceptionDto'];
export type Category = components['schemas']['CategoryDto'];
export type TopCategory = components['schemas']['TopCategoryDto'];
export type LoginEvent = components['schemas']['LoginEventDto'];
export type LoginEventsPage = components['schemas']['LoginEventsPageDto'];
export type Challenge = components['schemas']['ChallengeDto'];
export type ChallengeResult = components['schemas']['ChallengeResultDto'];
export type CreateChallenge = components['schemas']['CreateChallengeDto'];
export type ChallengesWeek = components['schemas']['ChallengesWeekDto'];
export type ChallengeCard = components['schemas']['ChallengeCardDto'];
export type PendingChallenge = components['schemas']['PendingChallengeDto'];
export type Review = components['schemas']['ReviewDto'];
export type ReviewChallenge = components['schemas']['ReviewChallengeDto'];
export type ReviewChoice = components['schemas']['ReviewChoiceDto'];
export type AdminUserRow = components['schemas']['AdminUserRowDto'];
export type AdminUsersPage = components['schemas']['AdminUsersPageDto'];
export type CronStatus = components['schemas']['CronStatusDto'];
export type Inquiry = components['schemas']['InquiryDto'];
export type InquiriesPage = components['schemas']['InquiriesPageDto'];
export type AdminInquiry = components['schemas']['AdminInquiryDto'];
export type AdminInquiriesPage = components['schemas']['AdminInquiriesPageDto'];
export type Group = components['schemas']['GroupDto'];
export type GroupChallenge = components['schemas']['GroupChallengeDto'];
export type InvitePreview = components['schemas']['InvitePreviewDto'];
export type AcceptInviteResult = components['schemas']['AcceptInviteResultDto'];

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown, // 409 RECORD_CONFLICT 의 서버본 등
  ) {
    super(message);
  }
}

export async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = loadToken();
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Client': CLIENT,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  // 만료가 가까우면 서버가 새 토큰을 실어 보낸다(API 1-1 자동 연장).
  const renewed = res.headers.get('X-New-Token');
  if (renewed) saveToken(renewed);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const err = new ApiError(
      res.status,
      body?.error?.code ?? 'UNKNOWN',
      body?.error?.message ?? `요청 실패 (${res.status})`,
      body?.error?.details,
    );
    // 토큰이 끝났거나(401) 관리자가 막았으면(403 LOGIN_BLOCKED, 다음 요청부터 바로) 이 기기 로그인을 끝낸다
    // 토큰을 붙여 보낸 요청만. 그 사이 토큰이 바뀌었으면(모든 기기 로그아웃 → 바로 재로그인) 늦게 온 401 은 무시(리뷰 10-25)
    if ((res.status === 401 || err.code === 'LOGIN_BLOCKED') && token && loadToken() === token) {
      authLost(err.code === 'LOGIN_BLOCKED' ? err.message : null);
    }
    throw err;
  }
  if (res.status === 204) return undefined as T; // DELETE · logout-all 은 몸통이 없다
  return res.json() as Promise<T>;
}

export function getHealth(signal?: AbortSignal): Promise<Health> {
  return call<Health>('/v1/health', { signal });
}

export async function loginWithGoogle(idToken: string): Promise<LoginResult> {
  const result = await call<LoginResult>('/v1/auth/google', { method: 'POST', body: JSON.stringify({ idToken }) });
  saveToken(result.token);
  return result;
}

// 앱 연결 코드(#81): Expo Go 는 구글 로그인이 안 돼서, 웹에서 만든 8자리 코드로 같은 계정에 들어간다.
export async function loginWithLinkCode(code: string): Promise<LoginResult> {
  const result = await call<LoginResult>('/v1/auth/link', { method: 'POST', body: JSON.stringify({ code }) });
  saveToken(result.token);
  return result;
}

export function createLinkCode(): Promise<components['schemas']['LinkCodeDto']> {
  return call('/v1/auth/link-code', { method: 'POST' });
}

export function getMe(signal?: AbortSignal): Promise<Me> {
  return call<Me>('/v1/me', { signal });
}

export function patchMe(body: UpdateMe): Promise<Me> {
  return call<Me>('/v1/me', { method: 'PATCH', body: JSON.stringify(body) });
}

export async function getTimetables(signal?: AbortSignal): Promise<Timetable[]> {
  return (await call<components['schemas']['TimetablesDto']>('/v1/timetables', { signal })).timetables;
}

// 교대 근무 코드(#31) — GET /timetables 에 같이 온다
export type ShiftCode = components['schemas']['ShiftCodeDto'];
export type ShiftCodeInput = components['schemas']['ShiftCodeInput'];
export async function getShiftCodes(signal?: AbortSignal): Promise<ShiftCode[]> {
  return (await call<components['schemas']['TimetablesDto']>('/v1/timetables', { signal })).shiftCodes;
}
export async function putShiftCodes(codes: ShiftCodeInput[]): Promise<ShiftCode[]> {
  return (
    await call<components['schemas']['ShiftCodesDto']>('/v1/shift-codes', {
      method: 'PUT',
      body: JSON.stringify({ codes }),
    })
  ).shiftCodes;
}
// 이번 주 근무표 통째로(#31) → 다시 계산한 그 주 묶음
export function putWeekShifts(week: string, shifts: { date: string; codeId: string }[]): Promise<Week> {
  return call<Week>(`/v1/weeks/${week}/shifts`, { method: 'PUT', body: JSON.stringify({ shifts }) });
}

export function createTimetable(body: components['schemas']['CreateTimetableDto']): Promise<Timetable> {
  return call<Timetable>('/v1/timetables', { method: 'POST', body: JSON.stringify(body) });
}

// 블록이 바뀌면 서버가 새 행을 만들어 새 id 를 돌려준다(다음 주부터 반영).
// 설정 18번: 하나뿐인 시간표도 지울 수 있다(다른 게 있으면 기본은 409 DEFAULT_TIMETABLE) → 3번에서 새로 만든다
export function deleteTimetable(id: string): Promise<void> {
  return call<void>(`/v1/timetables/${id}`, { method: 'DELETE' });
}

// 설정 18번. 둘 다 끝나면 이 기기 토큰도 지워야 한다(세션 signOut)
export function logoutAll(): Promise<void> {
  return call<void>('/v1/me/logout-all', { method: 'POST' });
}

export function deleteMe(): Promise<void> {
  return call<void>('/v1/me', { method: 'DELETE' });
}

export function updateTimetable(id: string, body: components['schemas']['UpdateTimetableDto']): Promise<Timetable> {
  return call<Timetable>(`/v1/timetables/${id}`, { method: 'PUT', body: JSON.stringify(body) });
}

// 저장하지 않고 틈만 계산(3번 저장 버튼 숫자, 7번 전·후). 계산은 서버에만(코드설계 2-3).
export function previewGap(body: components['schemas']['GapPreviewDto'], signal?: AbortSignal): Promise<Gap> {
  return call<Gap>('/v1/weeks/preview', { method: 'POST', body: JSON.stringify(body), signal });
}

// 이번 주 묶음(6번). 없으면 서버가 그 주 행을 만든다. week = 'current' 또는 월요일 날짜.
export function getWeek(week: string, signal?: AbortSignal): Promise<Week> {
  return call<Week>(`/v1/weeks/${week}`, { signal });
}

// 7 이번 주만 다른 일정 통째로 바꾸기(#30) → 다시 계산한 그 주 묶음
export function putWeekExceptions(week: string, exceptions: WeekException[]): Promise<Week> {
  return call<Week>(`/v1/weeks/${week}/exceptions`, { method: 'PUT', body: JSON.stringify({ exceptions }) });
}

// 이번 주에 쓸 시간표 바꾸기(#32) — 이번 주만. 기본(다음 주부터)은 그대로
export function putWeekTimetable(week: string, timetableId: string): Promise<Week> {
  return call<Week>(`/v1/weeks/${week}/timetable`, { method: 'PUT', body: JSON.stringify({ timetableId }) });
}

// 쉬어가기 켜기/끄기(#34) — 이번 주만. 다음 주는 자동으로 돌아옴
export function putWeekRest(week: string, on: boolean): Promise<Week> {
  return call<Week>(`/v1/weeks/${week}/rest`, { method: 'PUT', body: JSON.stringify({ on }) });
}

// 목표 조정(#33) — 맞추기(고른 것만) 또는 그대로(그 주엔 다시 안 물음). 204, 화면은 /today 를 다시 읽는다
export function postAdjustment(
  body: { action: 'apply'; targets: { challengeId: string; target: number }[] } | { action: 'keep' },
): Promise<void> {
  return call<void>('/v1/weeks/current/adjustment', { method: 'POST', body: JSON.stringify(body) });
}

// 월간 목표(#37) — 17번 · 8번 위 · 13번 연결
export type MonthlyGoal = components['schemas']['MonthlyGoalDto'];
export type MonthlyGoals = components['schemas']['MonthlyGoalsDto'];
export type MonthReview = components['schemas']['MonthReviewDto'];

export function getMonthlyGoals(month: string, signal?: AbortSignal): Promise<MonthlyGoals> {
  return call<MonthlyGoals>(`/v1/monthly-goals?month=${encodeURIComponent(month)}`, { signal });
}

export function createMonthlyGoal(body: components['schemas']['CreateMonthlyGoalDto']): Promise<MonthlyGoal> {
  return call<MonthlyGoal>('/v1/monthly-goals', { method: 'POST', body: JSON.stringify(body) });
}

export function patchMonthlyGoal(
  id: string,
  body: components['schemas']['UpdateMonthlyGoalDto'],
): Promise<MonthlyGoal> {
  return call<MonthlyGoal>(`/v1/monthly-goals/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
}

export function deleteMonthlyGoal(id: string): Promise<void> {
  return call<void>(`/v1/monthly-goals/${id}`, { method: 'DELETE' });
}

export function getMonthReview(month: string, signal?: AbortSignal): Promise<MonthReview> {
  return call<MonthReview>(`/v1/months/${encodeURIComponent(month)}/review`, { signal });
}

// 앱 제안 '괜찮아요'(#35) — 이번 주만 사라짐
export function dismissSuggestion(key: string): Promise<void> {
  return call<void>('/v1/dismissals', { method: 'POST', body: JSON.stringify({ key, week: 'current' }) });
}

// 팀 대결(#42) — 초대 만들기·우리 그룹 대결·초대 미리보기·수락·그만두기
export type Battle = components['schemas']['BattleDto'];
export type BattleInvite = components['schemas']['BattleInvitePreviewDto'];
export function createBattle(groupId: string, body: components['schemas']['CreateBattleDto']): Promise<Battle> {
  return call<Battle>(`/v1/groups/${groupId}/battles`, { method: 'POST', body: JSON.stringify(body) });
}
export type GroupBattle = components['schemas']['GroupBattleDto'];
// 우리 그룹 대결 칸 + 이번 달 팀 순위(#44)
export function getGroupBattle(groupId: string, signal?: AbortSignal): Promise<GroupBattle> {
  return call<GroupBattle>(`/v1/groups/${groupId}/battle`, { signal });
}
export function getBattleInvite(code: string, signal?: AbortSignal): Promise<BattleInvite> {
  return call<BattleInvite>(`/v1/battles/invite/${encodeURIComponent(code)}`, { signal });
}
export function acceptBattle(code: string, body: components['schemas']['AcceptBattleDto']): Promise<Battle> {
  return call<Battle>(`/v1/battles/invite/${encodeURIComponent(code)}/accept`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}
export function stopBattle(id: string): Promise<void> {
  return call<void>(`/v1/battles/${id}/stop`, { method: 'POST' });
}

// 알림 설정·구독(#28)
export type NotificationPrefs = components['schemas']['NotificationPrefsDto'];
export type NotificationPref = components['schemas']['NotificationPrefDto'];
export function getNotificationPrefs(signal?: AbortSignal): Promise<NotificationPrefs> {
  return call<NotificationPrefs>('/v1/notification-prefs', { signal });
}
export function putNotificationPrefs(
  prefs: components['schemas']['NotificationPrefInput'][],
): Promise<NotificationPrefs> {
  return call<NotificationPrefs>('/v1/notification-prefs', { method: 'PUT', body: JSON.stringify({ prefs }) });
}
export function putPushSubscription(token: string, platform: 'ios' | 'android'): Promise<void> {
  return call<void>('/v1/push-subscriptions', { method: 'PUT', body: JSON.stringify({ token, platform }) });
}
export function deletePushSubscription(token: string): Promise<void> {
  return call<void>(`/v1/push-subscriptions?token=${encodeURIComponent(token)}`, { method: 'DELETE' });
}
// 오프라인 로그아웃 뒤 남은 구독 지우기(#124) — 그때의 토큰으로. 지금 로그인과 섞이지 않게 call() 을 안 씀(401 이 지금 세션을 끝내면 안 돼서).
// 결과: 'done'(지움·이미 없음·그 토큰이 끝남 — 더 할 게 없음) / 'retry'(오프라인·서버 오류)
export async function deletePushSubscriptionAs(token: string, authToken: string): Promise<'done' | 'retry'> {
  try {
    const res = await fetch(`${BASE_URL}/v1/push-subscriptions?token=${encodeURIComponent(token)}`, {
      method: 'DELETE',
      headers: { 'X-Client': CLIENT, Authorization: `Bearer ${authToken}` },
    });
    return res.ok || res.status === 401 || res.status === 403 || res.status === 404 ? 'done' : 'retry';
  } catch {
    return 'retry';
  }
}
export function sendTestPush(): Promise<components['schemas']['TestPushResultDto']> {
  return call('/v1/push-subscriptions/test', { method: 'POST' });
}

export const apiBaseUrl = BASE_URL;

// 관리자 29번. 커서 방식(API 1장): 앞 응답의 nextCursor 를 넘기면 다음 장.
export function getLoginEvents(
  q: { result?: 'success' | 'fail'; userId?: string; cursor?: string | null; limit?: number },
  signal?: AbortSignal,
): Promise<LoginEventsPage> {
  const qs = new URLSearchParams();
  if (q.result) qs.set('result', q.result);
  if (q.userId) qs.set('userId', q.userId);
  if (q.cursor) qs.set('cursor', q.cursor);
  if (q.limit) qs.set('limit', String(q.limit));
  const tail = qs.toString();
  return call<LoginEventsPage>(`/v1/admin/login-events${tail ? `?${tail}` : ''}`, { signal });
}

// 카테고리(설정 18번 · 챌린지 만들기 13번). 대분류는 기본 11개, 소분류는 내가 만든 것.
export async function getCategories(includeHidden: boolean, signal?: AbortSignal): Promise<TopCategory[]> {
  return (
    await call<components['schemas']['CategoriesDto']>(`/v1/categories${includeHidden ? '?includeHidden=true' : ''}`, {
      signal,
    })
  ).categories;
}

export function createCategory(body: { parentId: string; name: string }): Promise<Category> {
  return call<Category>('/v1/categories', { method: 'POST', body: JSON.stringify(body) });
}

export function patchCategory(id: string, body: { name?: string; hidden?: boolean }): Promise<Category> {
  return call<Category>(`/v1/categories/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
}

// 챌린지 만들기(13번). 만들기 + 내 참여 + 이번 기간 목표 한 번에. 틈보다 크면 warnings 에 OVER_GAP(저장은 됨).
export function createChallenge(body: CreateChallenge): Promise<ChallengeResult> {
  return call<ChallengeResult>('/v1/challenges', { method: 'POST', body: JSON.stringify(body) });
}

// 8번 정하기 화면 한 장. week = 'current' 또는 월요일 날짜. 서버가 그 주 행을 만들며 틈을 계산(6번과 같은 숫자).
export function getChallenges(week: string, signal?: AbortSignal): Promise<ChallengesWeek> {
  return call<ChallengesWeek>(`/v1/challenges?week=${week}`, { signal });
}

// 이어하기 대기를 지난 목표 그대로 깐다(멱등). 응답은 getChallenges 와 같음.
export function continueWeek(week: string): Promise<ChallengesWeek> {
  return call<ChallengesWeek>(`/v1/weeks/${week}/continue`, { method: 'POST' });
}

// 그룹 챌린지 참여 + 이번 기간 내 목표(#38). 이미 참여면 200 으로 지금 상태.
export function joinChallenge(id: string, body: components['schemas']['JoinChallengeDto']): Promise<ChallengeResult> {
  return call<ChallengeResult>(`/v1/challenges/${id}/members`, { method: 'POST', body: JSON.stringify(body) });
}

// 그룹(#38): 내 그룹·만들기·초대 링크 다시 만들기
export async function getGroups(signal?: AbortSignal): Promise<Group[]> {
  return (await call<components['schemas']['GroupListDto']>('/v1/groups', { signal })).groups;
}
export function createGroup(name: string): Promise<Group> {
  return call<Group>('/v1/groups', { method: 'POST', body: JSON.stringify({ name }) });
}
// 그룹 나가기(#41) — 그 그룹 챌린지 참여도 끊김(기록은 남음). 주인이면 넘기고, 마지막이면 그룹이 닫힘.
// 응원 이모지(#40) — 같은 이모지는 하루 한 번, 두 번째는 sent=false(에러 아님)
export const CHEER_EMOJIS = ['👏', '🔥', '💪', '❤️'] as const;
export type CheerEmoji = (typeof CHEER_EMOJIS)[number];
export function sendCheer(memberId: string, emoji: CheerEmoji): Promise<components['schemas']['CheerResultDto']> {
  return call('/v1/cheers', { method: 'POST', body: JSON.stringify({ memberId, emoji }) });
}
// 순위(30번)에서 사람에게(#124) — 지금 같은 그룹에 있는 사람만
export function sendPersonCheer(toUserId: string, emoji: CheerEmoji): Promise<components['schemas']['CheerResultDto']> {
  return call('/v1/cheers', { method: 'POST', body: JSON.stringify({ toUserId, emoji }) });
}

// 개인 순위(#124, 30번) — 채움률. 친구(지금 같은 그룹 전부)·그룹 범위, 이번 주·이번 달
export type Ranking = components['schemas']['RankingDto'];
export function getRankings(
  q: { scope?: 'friends' | 'group'; period?: 'week' | 'month'; groupId?: string },
  signal?: AbortSignal,
): Promise<Ranking> {
  const p = new URLSearchParams();
  if (q.scope) p.set('scope', q.scope);
  if (q.period) p.set('period', q.period);
  if (q.groupId) p.set('groupId', q.groupId);
  const qs = p.toString();
  return call<Ranking>(`/v1/rankings${qs ? `?${qs}` : ''}`, { signal });
}

export function leaveGroup(groupId: string): Promise<void> {
  return call<void>(`/v1/groups/${groupId}/members/me`, { method: 'DELETE' });
}
export async function regenerateInviteCode(groupId: string): Promise<string> {
  return (await call<components['schemas']['InviteCodeDto']>(`/v1/groups/${groupId}/invite-code`, { method: 'POST' }))
    .inviteCode;
}

// 초대 미리보기(공개 — 토큰 없어도 됨)·수락. code 는 링크의 base32 10자, c 는 같이 하자는 그룹 챌린지.
export function getInvite(code: string, c: string | null, signal?: AbortSignal): Promise<InvitePreview> {
  return call<InvitePreview>(`/v1/invites/${encodeURIComponent(code)}${c ? `?c=${encodeURIComponent(c)}` : ''}`, {
    signal,
  });
}
export function acceptInvite(
  code: string,
  body: components['schemas']['AcceptInviteDto'] = {},
): Promise<AcceptInviteResult> {
  return call<AcceptInviteResult>(`/v1/invites/${encodeURIComponent(code)}/accept`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

// 13번 수정 모드. 이름·카테고리·반복만(측정·기간은 못 바꿈).
export function patchChallenge(id: string, body: components['schemas']['UpdateChallengeDto']): Promise<Challenge> {
  return call<Challenge>(`/v1/challenges/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
}

export function setChallengeTarget(
  id: string,
  start: string,
  body: components['schemas']['SetTargetDto'],
): Promise<ChallengeResult> {
  return call<ChallengeResult>(`/v1/challenges/${id}/periods/${start}/target`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

// 끝내기(archived_at). 기록은 남는다.
export function archiveChallenge(id: string): Promise<void> {
  return call<void>(`/v1/challenges/${id}`, { method: 'DELETE' });
}

// 15·20 회고 한 장. week = 'current' 또는 월요일. 확정 전이면 finalized=false(숫자가 바뀔 수 있음).
export type MyStats = components['schemas']['MyStatsDto'];
// 설정 프로필 카드(#155)
export function getMyStats(signal?: AbortSignal): Promise<MyStats> {
  return call<MyStats>('/v1/me/stats', { signal });
}

export function getReview(week: string, signal?: AbortSignal): Promise<Review> {
  return call<Review>(`/v1/weeks/${week}/review`, { signal });
}

// 회고 끝내기: 주 챌린지마다 carry(다음 주로)/stop. 안 보낸 건 stop, 다시 보내면 덮어씀.
export function submitReview(week: string, choices: ReviewChoice[]): Promise<Review> {
  return call<Review>(`/v1/weeks/${week}/review`, { method: 'POST', body: JSON.stringify({ choices }) });
}

// 25 문의하기. 기기(X-Client)·브라우저(User-Agent)는 헤더로 가고 서버가 채운다.
export function createInquiry(body: components['schemas']['CreateInquiryDto']): Promise<Inquiry> {
  return call<Inquiry>('/v1/inquiries', { method: 'POST', body: JSON.stringify(body) });
}

// 내 문의(커서).
export function getInquiries(cursor: string | null, signal?: AbortSignal): Promise<InquiriesPage> {
  return call<InquiriesPage>(`/v1/inquiries${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { signal });
}

// 관리자 27번. 상태별(커서).
export function getAdminInquiries(
  status: 'open' | 'answered' | 'closed',
  cursor: string | null,
  signal?: AbortSignal,
): Promise<AdminInquiriesPage> {
  const qs = new URLSearchParams({ status });
  if (cursor) qs.set('cursor', cursor);
  return call<AdminInquiriesPage>(`/v1/admin/inquiries?${qs}`, { signal });
}

// 답변 보내기({ answer }) 또는 닫기({ close: true }) — 하나만.
export function updateInquiry(id: string, body: { answer: string } | { close: true }): Promise<AdminInquiry> {
  return call<AdminInquiry>(`/v1/admin/inquiries/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
}

// 관리자 26번. 요약 3칸 + 사용자 줄(커서). q = 닉네임·이름·이메일 일부.
export function getAdminUsers(q: string, cursor: string | null, signal?: AbortSignal): Promise<AdminUsersPage> {
  const qs = new URLSearchParams();
  if (q) qs.set('q', q);
  if (cursor) qs.set('cursor', cursor);
  const tail = qs.toString();
  return call<AdminUsersPage>(`/v1/admin/users${tail ? `?${tail}` : ''}`, { signal });
}

// 로그인 막기/풀기 · role. reason 은 admin_actions 에 남는다. 내 계정은 409 ADMIN_SELF.
export function patchAdminUser(
  id: string,
  body: components['schemas']['UpdateAdminUserDto'],
): Promise<components['schemas']['AdminUserDto']> {
  return call(`/v1/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
}
// 막힌 사람 대신 탈퇴(#124)
export function withdrawAdminUser(id: string, reason?: string): Promise<void> {
  return call<void>(`/v1/admin/users/${id}/withdraw`, { method: 'POST', body: JSON.stringify({ reason }) });
}

// 26번 위 크론 카드(cron_runs).
// 관리자 28번 알림 큐(#29)
export type AdminNotifications = components['schemas']['AdminNotificationsDto'];
export function getAdminNotifications(
  status: 'pending' | 'failed' | 'sent' | 'canceled',
  signal?: AbortSignal,
): Promise<AdminNotifications> {
  return call<AdminNotifications>(`/v1/admin/notifications?status=${status}`, { signal });
}
export function changeAdminNotification(id: string, action: 'resend' | 'cancel'): Promise<void> {
  return call<void>(`/v1/admin/notifications/${id}`, { method: 'PATCH', body: JSON.stringify({ action }) });
}

export function getAdminCrons(signal?: AbortSignal): Promise<CronStatus[]> {
  return call<CronStatus[]>('/v1/admin/crons', { signal });
}

// 틈 계획(#207) — 틈에 넣은 할 일. 숫자(틈 · 채움)와 무관, 보여 주기만
export type Plan = components['schemas']['PlanDto'];
export type PlanList = components['schemas']['PlanListDto'];
export function getPlans(week: string, signal?: AbortSignal): Promise<PlanList> {
  return call<PlanList>(`/v1/plans?week=${week}`, { signal });
}
export function createPlan(body: components['schemas']['CreatePlanDto']): Promise<Plan> {
  return call<Plan>('/v1/plans', { method: 'POST', body: JSON.stringify(body) });
}
export function updatePlan(id: string, body: components['schemas']['UpdatePlanDto']): Promise<Plan> {
  return call<Plan>(`/v1/plans/${id}`, { method: 'PUT', body: JSON.stringify(body) });
}
export function deletePlan(id: string): Promise<void> {
  return call<void>(`/v1/plans/${id}`, { method: 'DELETE' });
}
