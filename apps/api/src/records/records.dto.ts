import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsISO8601, IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';

// 시각은 오프셋(Z 또는 ±hh:mm)이 있는 ISO 만 — 없으면 서버 시간대로 읽혀 Render(UTC)와 폰(KST)이 9시간 어긋난다. 주 날짜('2026-W43') 같은 ISO 변형도 막는다(리뷰 10-26).
const OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;
import { MEASURES, type Measure, PERIODS, type Period, WHEN_HINTS, type WhenHint } from '../challenges/challenge.entity.js';
import { type Source } from './record.entity.js';
import { BUNDLES, type Bundle } from '../weeks/gap.js';

// POST /v1/records — 3초 기록. +N분은 minutes, 방금 끝은 둘 다 없이(서버가 추정), 횟수는 qty.
export class CreateRecordDto {
  @ApiProperty({ format: 'uuid', description: '기기가 만든 ID — 같은 값이면 한 번만 저장(멱등)' })
  @IsUUID()
  clientEventId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  challengeId: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: '끝난 시각. 없으면 서버 지금. 서버보다 2분 넘게 앞서면 422 FUTURE_TIME',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(OFFSET, { message: '시각은 시간대(Z 또는 +09:00)가 있어야 해요' })
  endedAt?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: '시작 시각. minutes 와 둘 중 하나. 둘 다 없으면 "방금 끝" 추정(1회 최소 → 최근 3번 평균 → 30분)',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(OFFSET, { message: '시각은 시간대(Z 또는 +09:00)가 있어야 해요' })
  startedAt?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 1440, description: '+N분. 끝에서 거슬러 시작을 잡는다' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  minutes?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 99, description: '횟수 챌린지의 개수(코테 2문제 = 2). 시간 챌린지는 1' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99)
  qty?: number;

  @ApiPropertyOptional({ enum: ['tap', 'plus'], description: '기본 tap' })
  @IsOptional()
  @IsIn(['tap', 'plus'])
  source?: 'tap' | 'plus';
}

export class RecordDto {
  @ApiProperty() id: string;
  @ApiProperty() challengeId: string;
  @ApiProperty({ type: String, format: 'date-time' }) startedAt: Date;
  @ApiProperty({ type: String, format: 'date-time' }) endedAt: Date;
  @ApiProperty() qty: number;
  @ApiProperty({ enum: ['tap', 'plus', 'timer', 'edit'] }) source: Source;
  @ApiProperty({ description: '분' }) minutes: number;
  @ApiProperty({ description: '수정 충돌용. 고칠 때 baseRev 로 돌려보낸다' }) rev: number;
}

// GET /v1/records?week=&challengeId= — 그 주 기록 목록 + 겹침
export class RecordItemDto extends RecordDto {
  @ApiProperty() challengeName: string;
  @ApiProperty({ type: [String], description: '이 기록과 시간이 겹치는 내 기록 id' }) overlapIds: string[];
}

export class RecordListDto {
  @ApiProperty({ example: '2026-10-19' }) weekStart: string;
  @ApiProperty({
    type: [RecordItemDto],
    description:
      '그 주와 겹치는 것(주를 넘는 기록은 두 주 다, 0분 기록은 그 시각이 든 주, 월 00:00 정각에 끝난 건 두 주 다. 지운 것·켜진 타이머 제외), 끝난 시각 최근 것부터',
  })
  records: RecordItemDto[];
}

// PATCH /v1/records/{id} — 보낸 칸만. 시작은 startedAt 또는 minutes(끝에서 거슬러), 챌린지를 바꾸면 그 참여로 옮긴다.
export class UpdateRecordDto {
  @ApiProperty({ minimum: 0, description: '마지막으로 본 rev. 서버와 다르면 409 RECORD_CONFLICT + 서버본' })
  @IsInt()
  @Min(0)
  baseRev: number;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  challengeId?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(OFFSET, { message: '시각은 시간대(Z 또는 +09:00)가 있어야 해요' })
  endedAt?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(OFFSET, { message: '시각은 시간대(Z 또는 +09:00)가 있어야 해요' })
  startedAt?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 1440, description: '길이(분). 끝에서 거슬러 시작을 잡는다' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1440)
  minutes?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 99 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99)
  qty?: number;
}

export class RecordWarningDto {
  @ApiProperty({
    enum: ['OVERLAP', 'LATE_FOR_FINALIZED'],
    description:
      "OVERLAP = 겹침, LATE_FOR_FINALIZED = 마감(끝난 다음 날 12:00 KST)이 지난 주·기간 — '이미 확정된 기간이라 점수에는 안 들어가요'",
  })
  code: 'OVERLAP' | 'LATE_FOR_FINALIZED';
  @ApiProperty({ type: [String], description: '겹친 기록 id(OVERLAP 일 때만, 아니면 빈 배열)' }) recordIds: string[];
}

export class RecordResultDto {
  @ApiProperty({ type: RecordDto }) record: RecordDto;
  @ApiProperty({
    type: [RecordWarningDto],
    description: '겹치면 OVERLAP, 확정된 주면 LATE_FOR_FINALIZED(둘 다 저장은 됨)',
  })
  warnings: RecordWarningDto[];
  @ApiProperty({ description: '같은 clientEventId 로 이미 저장돼 있던 것' }) duplicate: boolean;
}

// GET /v1/today — 9번 홈 한 장
export class TodayChallengeDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: MEASURES }) measure: Measure;
  @ApiProperty({ enum: PERIODS }) period: Period;
  @ApiProperty() isHabit: boolean;
  @ApiProperty({ nullable: true, enum: WHEN_HINTS, description: "하기 좋은 때(13번 '언제') — 홈 '지금' 태그: 지금 틈 조각 묶음과 같으면(#147)" })
  whenHint: WhenHint | null;
  @ApiProperty({ nullable: true, type: String, description: '그룹 챌린지면 그룹 이름 — 홈 줄 · 기록 바 태그(같은 이름 둘 구분, #163)' })
  groupName: string | null;
  @ApiProperty({ nullable: true, type: Number, description: '이번 기간 목표(분 또는 회). 아직 안 정했으면 null' })
  target: number | null;
  @ApiProperty({ nullable: true, type: Number }) minSessionMinutes: number | null;
  @ApiProperty({ description: '이번 기간 진행(분 또는 회) — review/aggregate.ts' }) progress: number;
  @ApiProperty({ description: '"방금 끝" 추정 길이(분). 횟수만·습관은 0' }) estimateMinutes: number;
  @ApiProperty({ nullable: true, type: String, format: 'date-time', description: '이 챌린지 마지막 기록 끝 시각' })
  lastRecordedAt: Date | null;
}

export class ReviewPromptDto {
  @ApiProperty({ example: '2026-10-19', description: '회고할 주(월요일)' }) week: string;
  @ApiProperty({
    enum: ['this', 'last'],
    description: "this = 일요일 18시 뒤 '이번 주 돌아보기', last = 월요일 하루 '지난주 회고부터'(#141)",
  })
  kind: 'this' | 'last';
}

// 켜진 타이머(⑥ → ② 10-26). 경과는 폰이 server_now 기준으로 센다. 24번 시트의 추정 끝 = startedAt + estimateMinutes.
export class TimerDto {
  @ApiProperty() id: string;
  @ApiProperty() challengeId: string;
  @ApiProperty() challengeName: string;
  @ApiProperty({ enum: MEASURES }) measure: Measure;
  @ApiProperty() isHabit: boolean;
  @ApiProperty({ type: String, format: 'date-time', description: '서버 시각으로 저장한 시작' }) startedAt: Date;
  @ApiProperty({ description: '"방금 끝"과 같은 추정 길이(분) — 24번 시트가 끝 시각을 미리 채울 때' })
  estimateMinutes: number;
}

// POST /v1/timer — 시작. 시작 시각은 서버 지금(폰 시계 안 씀).
export class StartTimerDto {
  @ApiProperty({ format: 'uuid', description: '기기가 만든 ID — 같은 값이면 한 번만(멱등)' })
  @IsUUID()
  clientEventId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  challengeId: string;
}

export class StartTimerResultDto {
  @ApiProperty({
    type: TimerDto,
    nullable: true,
    description: '켜진 타이머. 같은 ID 로 다시 보냈는데 그사이 꺼졌으면 null',
  })
  timer: TimerDto | null;
  @ApiProperty({ description: '같은 clientEventId 로 이미 만든 것' }) duplicate: boolean;
}

// POST /v1/timer/stop — 끝. 조건부 UPDATE 라 두 기기가 같이 꺼도 한 번만.
export class StopTimerDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  recordId: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: '끝난 시각. 없으면 서버 지금. 24번 시트에서 고친 시각. 24시간 넘으면 422 TIMER_TOO_LONG',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(OFFSET, { message: '시각은 시간대(Z 또는 +09:00)가 있어야 해요' })
  endedAt?: string;
}

// 오늘 비는 구간 하나(#96) — weeks/gap.ts 의 그 주 틈 조각 중 오늘 것(30분 이상). 분은 KST 그날 0시부터
export class WeekGapPieceDto {
  @ApiProperty({ description: '0=월 … 6=일' }) weekday: number;
  @ApiProperty() startMin: number;
  @ApiProperty() endMin: number;
  @ApiProperty({ description: '그 조각 안에서 채운 분(겹침 한 번)' }) filledMinutes: number;
}

export class TodayGapPieceDto {
  @ApiProperty() startMin: number;
  @ApiProperty({ description: '그날 안에서 끝(최대 1440)' }) endMin: number;
  @ApiProperty({ enum: BUNDLES }) bundle: Bundle;
  @ApiProperty({ description: '이 구간에 이미 채운 분 — 끝난 기록만(켜진 타이머는 끌 때 들어감), 겹침은 한 번만' }) filledMinutes: number;
}

// 목표 조정 제안(#33, 화면 11) — challenges/adjust.ts 가 만든 것 그대로
export class AdjustItemDto {
  @ApiProperty() challengeId: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: MEASURES }) measure: Measure;
  @ApiProperty({ description: "그룹 챌린지 — '내 목표만 바뀌어요'" }) isGroup: boolean;
  @ApiProperty({ nullable: true, type: Number }) minSessionMinutes: number | null;
  @ApiProperty({ description: '이번 주 진행(분 또는 회)' }) progress: number;
  @ApiProperty({ description: '지금 목표' }) from: number;
  @ApiProperty({ description: "제안 목표 — from 과 같으면 '그대로'" }) to: number;
  @ApiProperty({ description: '지금 목표로 남은 분' }) remainFromMinutes: number;
  @ApiProperty({ description: '제안 목표로 남은 분 — 앱은 켜고 끌 때 이 둘을 더하기만' }) remainToMinutes: number;
}

export class AdjustmentDto {
  @ApiProperty({ enum: ['gap_cut', 'behind'], description: 'gap_cut = 이번 주만 다른 일정으로 틈이 줄었음 · behind = 목요일부터 남은 목표가 남은 틈보다 큼' })
  reason: 'gap_cut' | 'behind';
  @ApiProperty({ description: '줄어든 틈(분). behind 면 0' }) cutMinutes: number;
  @ApiProperty({ nullable: true, type: String, description: "바빠요 이름(첫 번째) — '야근으로'" }) label: string | null;
  @ApiProperty({ description: '이름이 둘 이상' }) moreLabels: boolean;
  @ApiProperty() gapMinutes: number;
  @ApiProperty({ description: '지금부터 일요일 끝까지 남은 틈(분)' }) futureGapMinutes: number;
  @ApiProperty({ type: [AdjustItemDto] }) items: AdjustItemDto[];
}

export class TodayDto {
  @ApiProperty({ example: '2026-10-22', description: 'KST 오늘' }) date: string;
  @ApiProperty({ example: '2026-10-19' }) weekStart: string;
  @ApiProperty({ description: "이번 주 쉬어가기(#34) — 앱은 주 챌린지 진행 대신 '이번 주는 쉬어가요 · 다시 시작'. 기록은 그대로 됨" })
  isRest: boolean;
  @ApiProperty({ nullable: true, type: Number, description: '오늘 틈 몫(요일별 틈). 시간표 없으면 null' })
  todayGapMinutes: number | null;
  @ApiProperty({
    type: [TodayGapPieceDto],
    description: '오늘 비는 구간(30분 이상, 시각 순). 시간표 없으면 빈 배열 (#96)',
  })
  todayPieces: TodayGapPieceDto[];
  @ApiProperty({ nullable: true, type: Number }) weekGapMinutes: number | null;
  @ApiProperty({
    nullable: true,
    type: [Number],
    description: '요일별 채운 틈(분, 월~일 7칸) — 그날 틈 구간과 겹친 끝난 기록, 겹침 한 번. 이번 주 탭 막대(#149). 시간표 없으면 null',
  })
  weekFilledMinutes: number[] | null;
  @ApiProperty({
    type: () => [WeekGapPieceDto],
    description: '이번 주 틈 조각 전부 + 채운 분(#168 한 주 지도) — 요일·시각 순. 시간표 없으면 []',
  })
  weekPieces: WeekGapPieceDto[];
  @ApiProperty({ nullable: true, type: Number, description: '이번 주 틈 − 이번 주 기록(겹침 합침). 0 아래로 안 감' })
  weekRemainingMinutes: number | null;
  @ApiProperty({ description: '연속 주 — 확정된 주는 저장값, 그 뒤는 기록으로(이번 주 아직 없으면 지난 주까지)' })
  streakWeeks: number;
  @ApiProperty({ type: ReviewPromptDto, nullable: true, description: '회고 진입 카드. 띄울 게 없으면 null' })
  reviewPrompt: ReviewPromptDto | null;
  @ApiProperty({ nullable: true, type: String, description: '마지막으로 기록한 챌린지 — 고르기 칩 미리 선택' })
  lastChallengeId: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: "제안 한 줄: '지금 출퇴근 틈 · 독서 어때요?'. 걸린 챌린지 없으면 null",
  })
  suggestion: string | null;
  @ApiProperty({ nullable: true, enum: ['no_timetable', 'no_challenges'], description: '빈 상태(19번)' }) empty:
    'no_timetable' | 'no_challenges' | null;
  @ApiProperty({ type: [TodayChallengeDto], description: '끝내지 않은 내 챌린지, 남은 비율 큰 순' })
  challenges: TodayChallengeDto[];
  @ApiProperty({ type: TimerDto, nullable: true, description: '켜진 타이머(어느 기기에서 켰든 같다). 없으면 null' })
  timer: TimerDto | null;
  @ApiProperty({ type: AdjustmentDto, nullable: true, description: "목표 조정 제안(#33). 쉬는 주·'그대로' 고른 주·확정된 주·줄일 게 없으면 null" })
  adjustment: AdjustmentDto | null;
}
