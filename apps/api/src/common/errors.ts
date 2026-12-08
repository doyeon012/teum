import { HttpException } from '@nestjs/common';

// API.md 1-3 에러 코드 표 — 유일한 원본. 새 코드는 API.md 1-3 과 여기에 같이 추가한다(코드설계 2-4).
export const ERRORS = {
  UNAUTHENTICATED: { status: 401, message: '다시 로그인' },
  LOGIN_BLOCKED: { status: 403, message: '로그인이 막힌 계정' },
  FORBIDDEN: { status: 403, message: '권한 없음' },
  NOT_FOUND: { status: 404, message: '찾을 수 없음' },
  VALIDATION: { status: 400, message: '입력 오류' },
  ADMIN_SELF: { status: 409, message: '내 계정은 여기서 변경 불가' },
  CATEGORY_TAKEN: { status: 409, message: '이미 있는 이름' },
  NICKNAME_TAKEN: { status: 409, message: '이미 쓰는 닉네임' },
  TIMER_RUNNING: { status: 409, message: '이미 켜진 타이머 있음' },
  TIMER_TOO_LONG: { status: 422, message: '24시간 넘는 기록' },
  FUTURE_TIME: { status: 422, message: '기기 시계가 서버보다 앞섬' },
  GROUP_FULL: { status: 409, message: '그룹 정원 초과' },
  GROUP_TOO_SMALL: { status: 409, message: '멤버 부족' },
  BATTLE_ACTIVE: { status: 409, message: '이미 대결 중인 그룹' },
  NO_GROUP_CHALLENGE: { status: 409, message: '주 그룹 챌린지 있어야 평균 대결' },
  NOTIFICATION_EXPIRED: { status: 409, message: '지난 알림' },
  PERIOD_FINALIZED: { status: 409, message: '이미 확정된 기간' },
  PLAN_OVERLAP: { status: 409, message: '그 시간에 다른 계획 있음' },
  RECORD_CONFLICT: { status: 409, message: '다른 기기에서 먼저 수정됨' },
  PUSH_TOKEN_TAKEN: {
    status: 409,
    message: '이 폰은 다른 계정이 알림을 받는 중 · 그 계정에서 로그아웃 후 다시 켜기',
  },
  DEFAULT_TIMETABLE: { status: 409, message: '기본 시간표는 삭제 불가' },
  CHALLENGE_STARTED: { status: 409, message: '기록이 있는 챌린지는 재는 법 변경 불가 · 새로 만들기' },
  NO_TIMETABLE: { status: 409, message: '시간표 먼저 입력' },
  RATE_LIMITED: { status: 429, message: '요청이 너무 많음 · 잠시 뒤 다시 시도' },
  DB_UNAVAILABLE: { status: 503, message: 'DB 연결 실패' },
  INTERNAL: { status: 500, message: '일시 오류 · 다시 시도' },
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
