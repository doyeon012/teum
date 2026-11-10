import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  MEASURES,
  type Measure,
  PERIODS,
  type Period,
  SCOPES,
  type Scope,
  WHEN_HINTS,
  type WhenHint,
} from './challenge.entity.js';

const NAME = { min: 1, max: 30 };
export const TARGET_MAX = { time: 44_640, count: 1000 }; // 분(31일), 회
const normalize = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.normalize('NFC').trim() : value;

export class PeriodTargetDto {
  @ApiProperty({ example: '2026-10-19', description: '주 = KST 월요일, 달 = 1일' }) periodStart: string;
  @ApiProperty({ example: '2026-10-25' }) periodEnd: string;
  @ApiProperty({ description: '분(time) 또는 회(count·count_min)' }) target: number;
  @ApiProperty({ nullable: true, type: Number, description: 'count_min 일 때 1회 최소 분' }) minSessionMinutes:
    number | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time', description: '있으면 확정된 기간 — 목표 못 바꿈' })
  finalizedAt: Date | null;
  @ApiProperty({ nullable: true, type: Number, description: '목표 조정(#33) 전 목표 — 조정 안 했으면 null' })
  originalTarget: number | null;
  @ApiProperty({ nullable: true, type: Number, description: '조정할 때 그 주 틈(분)' }) gapAtAdjust: number | null;
  @ApiProperty({ nullable: true, type: String, description: '연결된 월 목표(#37)' }) monthlyGoalId: string | null;
}

export class ChallengeDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) categoryId: string | null;
  @ApiProperty({ enum: MEASURES }) measure: Measure;
  @ApiProperty({ enum: PERIODS }) period: Period;
  @ApiProperty({ description: '다음에도 이어하기' }) repeats: boolean;
  @ApiProperty({ description: '습관 = 틈 0분' }) isHabit: boolean;
  @ApiProperty({ nullable: true, enum: WHEN_HINTS }) whenHint: WhenHint | null;
  @ApiProperty({ enum: SCOPES, description: '혼자·그룹. 못 바꿈' }) scope: Scope;
  @ApiProperty({ nullable: true, type: String, description: 'scope=group 일 때만' }) groupId: string | null;
  @ApiProperty({
    description: '내가 만든 챌린지 — 아니면(그룹 챌린지 참여) 이름·카테고리·반복·끝내기는 못 하고 내 목표만',
  })
  isOwner: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: Date;
  @ApiProperty({ nullable: true, type: String, format: 'date-time', description: '끝낸 때' }) archivedAt: Date | null;
  @ApiProperty({
    type: PeriodTargetDto,
    nullable: true,
    description: '이번 기간 내 목표(만들기·목표 고치기 응답에서는 그 기간)',
  })
  myPeriod: PeriodTargetDto | null;
}

export const WARNINGS = ['OVER_GAP'] as const;
export class WarningDto {
  @ApiProperty({ enum: WARNINGS, description: 'OVER_GAP = 목표가 그 기간 틈보다 큼(저장은 됨)' })
  code: (typeof WARNINGS)[number];
}

// 만들기·목표 고치기 응답. 저장하고 알려만 줄 것은 warnings(API 1장).
export class ChallengeResultDto {
  @ApiProperty({ type: ChallengeDto }) challenge: ChallengeDto;
  @ApiProperty({ type: [WarningDto] }) warnings: WarningDto[];
  @ApiProperty({
    nullable: true,
    type: Number,
    description: '그 기간 틈(분). 달은 이번 주 틈 × 날수/7 어림. 시간표가 없으면 null',
  })
  gapMinutes: number | null;
}

class TargetFields {
  @ApiProperty({ minimum: 0, description: '분(time, ≤44640) 또는 회(count·count_min, ≤1000)' })
  @IsInt()
  @Min(0)
  @Max(TARGET_MAX.time)
  target: number;

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: 1440,
    nullable: true,
    description: 'count_min 일 때만, 필수',
  })
  @ValidateIf((o: TargetFields) => o.minSessionMinutes !== undefined && o.minSessionMinutes !== null)
  @IsInt()
  @Min(1)
  @Max(1440)
  minSessionMinutes?: number | null;
}

// POST /v1/challenges — 만들기 + 내 참여 + 이번 기간 목표. 그룹이면 그 그룹 멤버만(#38).
export class CreateChallengeDto extends TargetFields {
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      '월 목표 연결(#37) — 그 기간이 속한 달(주는 목요일 기준)의 내 목표. null 이면 연결 풀기, 안 보내면 그대로',
  })
  @IsOptional()
  @IsUUID()
  monthlyGoalId?: string | null;
  @ApiProperty({ minLength: NAME.min, maxLength: NAME.max })
  @Transform(normalize)
  @IsString()
  @Length(NAME.min, NAME.max)
  @Matches(/^[^\p{C}]+$/u, { message: '보이지 않는 문자는 안 돼요' })
  name: string;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true, description: '내 카테고리(대·소분류)' })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @ApiProperty({ enum: MEASURES })
  @IsIn(MEASURES)
  measure: Measure;

  @ApiProperty({ enum: PERIODS })
  @IsIn(PERIODS)
  period: Period;

  @ApiProperty({ description: '다음에도 이어하기' })
  @IsBoolean()
  repeats: boolean;

  @ApiPropertyOptional({ description: '습관 = 틈 0분. 기본 false' })
  @IsOptional()
  @IsBoolean()
  isHabit?: boolean;

  @ApiPropertyOptional({ type: String, enum: WHEN_HINTS, nullable: true })
  @IsOptional()
  @IsIn(WHEN_HINTS)
  whenHint?: WhenHint | null;

  @ApiPropertyOptional({ enum: SCOPES, description: '기본 solo. group 이면 groupId 필수, solo 면 보내면 400' })
  @IsOptional()
  @IsIn(SCOPES)
  scope?: Scope;

  @ApiPropertyOptional({ type: String, format: 'uuid', description: 'scope=group 일 때만. 내가 멤버인 그룹' })
  @IsOptional()
  @IsUUID()
  groupId?: string;
}

// PATCH /v1/challenges/{id} — 이름·카테고리·언제·반복. 기간·scope 는 못 바꿈(새로 만든다).
// 재는 법(measure)은 아직 안 쓴 혼자 챌린지만(#165) — 단위가 바뀌니 target(+ count_min 이면 minSessionMinutes)과 같이.
export class UpdateChallengeDto {
  @ApiPropertyOptional({ minLength: NAME.min, maxLength: NAME.max })
  @IsOptional()
  @Transform(normalize)
  @IsString()
  @Length(NAME.min, NAME.max)
  @Matches(/^[^\p{C}]+$/u, { message: '보이지 않는 문자는 안 돼요' })
  name?: string;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true, description: 'null 이면 카테고리 없음' })
  @ValidateIf((o: UpdateChallengeDto) => o.categoryId !== undefined && o.categoryId !== null)
  @IsUUID()
  categoryId?: string | null;

  @ApiPropertyOptional({ type: String, enum: WHEN_HINTS, nullable: true })
  @ValidateIf((o: UpdateChallengeDto) => o.whenHint !== undefined && o.whenHint !== null)
  @IsIn(WHEN_HINTS)
  whenHint?: WhenHint | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  repeats?: boolean;

  @ApiPropertyOptional({ enum: MEASURES, description: '기록·확정 기간이 없는 혼자 챌린지만(아니면 409 CHALLENGE_STARTED)' })
  @IsOptional()
  @IsIn(MEASURES)
  measure?: Measure;

  @ApiPropertyOptional({ minimum: 0, description: 'measure 와 같이만 — 새 단위의 목표(확정 안 된 내 기간 전부)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(TARGET_MAX.time)
  target?: number;

  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 1440, nullable: true, description: 'measure=count_min 일 때만' })
  @ValidateIf((o: UpdateChallengeDto) => o.minSessionMinutes !== undefined && o.minSessionMinutes !== null)
  @IsInt()
  @Min(1)
  @Max(1440)
  minSessionMinutes?: number | null;
}

// PUT /v1/challenges/{id}/periods/{start}/target
export class SetTargetDto extends TargetFields {
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      '월 목표 연결(#37) — 그 기간이 속한 달(주는 목요일 기준)의 내 목표. null 이면 연결 풀기, 안 보내면 그대로',
  })
  @IsOptional()
  @IsUUID()
  monthlyGoalId?: string | null;
}

// POST /v1/challenges/{id}/members — 그룹 챌린지 참여 + 이번 기간 내 목표(목표는 그룹이어도 각자).
export class JoinChallengeDto extends TargetFields {}

// GET /v1/challenges?week= — 8번 정하기 화면 한 장. 진행·넘어온 양은 기록·회고 이슈가 채울 때까지 null.
export class ChallengeCardDto extends ChallengeDto {
  @ApiProperty({ nullable: true, type: String, description: '카테고리 이름(없으면 null)' }) categoryName: string | null;
  @ApiProperty({ nullable: true, type: String, description: '그룹 챌린지면 그룹 이름' }) groupName: string | null;
  @ApiProperty({ description: '이번 주 틈을 쓰는 분. 달 챌린지는 목표 × 7/그 달 날수(10-25 결정). 목표 없으면 0' })
  weekUseMinutes: number;
  @ApiProperty({ nullable: true, type: Number, description: '이번 기간 기록 합(분 또는 회). 기록 이슈 전까지 null' })
  progress: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      "바로 앞 기간 회고에서 '다음 주로' 넘긴 못 채운 양(분 또는 회). 표시만 — 목표에 안 더한다(10-26 결정). 앞 기간이 확정 전·여기까지·다 채움이면 null",
  })
  carried: number | null;
  @ApiProperty({
    description:
      '재는 법을 못 바꿈 — 그룹 챌린지이거나, 기록(지운 것 빼고 · 켜진 타이머 포함)·확정된 기간이 있음(#165). false 면 PATCH measure 가능',
  })
  measureLocked: boolean;
}

// 이어하기 대기: 반복=이어하기인데 이번 기간 목표가 아직 없는 것. 지난 목표를 같이 보여 준다.
export class PendingChallengeDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: PERIODS }) period: Period;
  @ApiProperty({ description: '지난 기간 목표' }) lastTarget: number;
  @ApiProperty({ nullable: true, type: Number }) lastMinSessionMinutes: number | null;
}

// 앱 제안 1개(#35) — 8번 '틈이 제안해요'. 담기 = 13번 만들기를 이 값으로 채워 열기, 괜찮아요 = POST /dismissals { key }
export class SuggestionDto {
  @ApiProperty({ example: 'suggest:ai_trend', description: '거절 키' }) key: string;
  @ApiProperty({ example: 'AI 동향' }) name: string;
  @ApiProperty({ enum: MEASURES }) measure: Measure;
  @ApiProperty() isHabit: boolean;
  @ApiProperty({ enum: PERIODS }) period: Period;
  @ApiProperty({ description: '목표(분 또는 회) — 시간은 남은 틈의 10%(30분 단위)' }) target: number;
  @ApiProperty({ nullable: true, type: String, description: '내 대분류 중 그 이름(숨겼거나 없으면 null)' }) categoryId:
    string | null;
  @ApiProperty({ nullable: true, type: String }) categoryName: string | null;
}

// POST /v1/dismissals(#35)
export class DismissDto {
  @ApiProperty({
    example: 'suggest:ai_trend',
    description: "'suggest:<key>' — 그룹 초대 띠('invite:<id>')는 그 이슈에서",
  })
  @IsString()
  @Matches(/^suggest:[a-z_]{1,40}$/)
  key: string;
  @ApiPropertyOptional({ enum: ['current'], default: 'current' }) @IsOptional() @IsIn(['current']) week?: 'current';
}

export class ChallengesWeekDto {
  @ApiProperty({ example: '2026-10-19' }) weekStart: string;
  @ApiProperty({ nullable: true, type: Number, description: '그 주 틈(분). 시간표 없으면 null' }) gapMinutes:
    number | null;
  @ApiProperty({ description: '쓰기로 한 틈(분) = 카드 weekUseMinutes 합' }) usedMinutes: number;
  @ApiProperty({
    type: [ChallengeCardDto],
    description: '끝내지 않은, 내가 참여 중인 챌린지(내가 만든 것 + 그룹에서 참여한 것). 만든 순서',
  })
  challenges: ChallengeCardDto[];
  @ApiProperty({ type: [PendingChallengeDto], description: '이어하기 대기' }) pending: PendingChallengeDto[];
  @ApiProperty({ description: '그 주 전에 목표를 둔 적이 한 번도 없음 → 유형 추천 3개' }) firstWeek: boolean;
  @ApiProperty({
    type: SuggestionDto,
    nullable: true,
    description:
      '앱 제안 1개(#35). 첫 주에 카드 0개면(유형 추천 3개가 대신) · 다 있음 · 이번 주 거절 · 틈이 모자라면 null',
  })
  suggestion: SuggestionDto | null;
}

// POST /v1/weeks/{week}/adjustment(#33) — 맞추기(고른 것만 목표 줄임) 또는 그대로(그 주엔 다시 안 물음)
export class AdjustTargetDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() challengeId: string;
  @ApiProperty({ description: '새 목표(분 또는 회). 지금 목표보다 클 수 없음 — 조정은 줄이기만' })
  @IsInt()
  @Min(0)
  @Max(100000)
  target: number;
}

export class AdjustmentActionDto {
  @ApiProperty({ enum: ['apply', 'keep'] }) @IsIn(['apply', 'keep']) action: 'apply' | 'keep';
  @ApiPropertyOptional({ type: [AdjustTargetDto], maxItems: 50, description: 'apply 일 때 필수(1개 이상)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AdjustTargetDto)
  targets?: AdjustTargetDto[];
}
