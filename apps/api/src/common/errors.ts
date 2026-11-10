import { HttpException } from '@nestjs/common';

// API.md 1-3 에러 코드 표 — 유일한 원본. 새 코드는 API.md 1-3 과 여기에 같이 추가한다(코드설계 2-4).
export const ERRORS = {
  UNAUTHENTICATED: { status: 401, message: '다시 로그인해 주세요' },
  LOGIN_BLOCKED: { status: 403, message: '로그인이 막힌 계정이에요' },
  FORBIDDEN: { status: 403, message: '할 수 없는 동작이에요' },
  NOT_FOUND: { status: 404, message: '찾을 수 없어요' },
  VALIDATION: { status: 400, message: '입력을 확인해 주세요' },
  ADMIN_SELF: { status: 409, message: '내 계정은 여기서 바꿀 수 없어요' },
  CATEGORY_TAKEN: { status: 409, message: '이미 있는 이름이에요' },
  NICKNAME_TAKEN: { status: 409, message: '이미 쓰는 닉네임이에요' },
  TIMER_RUNNING: { status: 409, message: '이미 켜진 타이머가 있어요' },
  TIMER_TOO_LONG: { status: 422, message: '24시간이 넘는 기록이에요' },
  FUTURE_TIME: { status: 422, message: '시계가 서버보다 앞서 있어요' },
  GROUP_FULL: { status: 409, message: '그룹이 가득 찼어요' },
  GROUP_TOO_SMALL: { status: 409, message: '멤버가 더 필요해요' },
  BATTLE_ACTIVE: { status: 409, message: '이미 대결 중인 그룹이에요' },
  NOTIFICATION_EXPIRED: { status: 409, message: '지난 알림이에요' },
  PERIOD_FINALIZED: { status: 409, message: '이미 확정된 기간이에요' },
  RECORD_CONFLICT: { status: 409, message: '다른 기기에서 먼저 고쳤어요' },
  PUSH_TOKEN_TAKEN: {
    status: 409,
    message: '이 폰은 다른 계정이 알림을 받고 있어요. 그 계정에서 로그아웃한 뒤 다시 켜 주세요',
  },
  DEFAULT_TIMETABLE: { status: 409, message: '기본 시간표는 지울 수 없어요' },
  CHALLENGE_STARTED: { status: 409, message: '이미 쓰기 시작한 챌린지는 재는 법을 못 바꿔요 · 새로 만들어 주세요' },
  NO_TIMETABLE: { status: 409, message: '시간표를 먼저 넣어 주세요' },
  RATE_LIMITED: { status: 429, message: '요청이 너무 많아요. 잠시 뒤 다시 해 주세요' },
  DB_UNAVAILABLE: { status: 503, message: 'DB에 연결할 수 없어요' },
  INTERNAL: { status: 500, message: '잠시 문제가 생겼어요. 다시 시도해 주세요' },
} as const;

export type ErrorCode = keyof typeof ERRORS;

export type ApiErrorBody = { error: { code: ErrorCode; message: string; details?: unknown } };

// 코드만 넘기면 상태·기본 문구가 따라온다. 문구를 바꾸고 싶을 때만 두 번째 인자.
export function apiError(code: ErrorCode, message?: string, details?: unknown): HttpException {
  const def = ERRORS[code];
  const body: ApiErrorBody = {
    error: { code, message: message ?? def.message, ...(details !== undefined ? { details } : {}) },
  };
  return new HttpException(body, def.status);
}
