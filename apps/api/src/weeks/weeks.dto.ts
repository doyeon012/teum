import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { BlockInput } from '../timetables/timetables.dto.js';
import { BUNDLES, type Bundle } from './gap.js';

// POST /v1/weeks/preview 입력. 저장 전 시간표도 보낼 수 있게 블록을 그대로 받는다(10-23).
export class GapPreviewDto {
  @ApiProperty({ type: [BlockInput], maxItems: 200 })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => BlockInput)
  blocks: BlockInput[];

  @ApiProperty({ description: '식사 시간도 틈으로 칠지' })
  @IsBoolean()
  mealsAsGap: boolean;
}

export class GapPieceDto {
  @ApiProperty({ minimum: 0, maximum: 6 }) weekday: number;
  @ApiProperty() startMin: number;
  @ApiProperty({ description: '그날 안에서 끝(최대 1440)' }) endMin: number;
  @ApiProperty({ enum: BUNDLES }) bundle: Bundle;
}

// Record 로 쓰면 OpenAPI 에 optional 로 나가서 클래스로 못 박는다.
export class BundlesDto {
  @ApiProperty() commute: number;
  @ApiProperty() evening: number;
  @ApiProperty() weekend: number;
  @ApiProperty() other: number;
}

export class GapDto {
  @ApiProperty({ description: '이번 주 틈(분)' }) gapMinutes: number;
  @ApiProperty({ description: '일주일 − 잠' }) awakeMinutes: number;
  @ApiProperty({ description: '깨어 있는 시간 중 바쁜 시간. awake − fixed = gap' }) fixedMinutes: number;
  @ApiProperty({ type: [Number], description: '월…일 틈(분)' }) days: number[];
  @ApiProperty({ type: [GapPieceDto], description: '30분 이상 틈만, 요일·시각 순' }) pieces: GapPieceDto[];
  @ApiProperty({ type: () => BundlesDto, description: '묶음별 합(분). 짧은 틈 포함, 합 = gapMinutes' })
  bundles: Record<Bundle, number>;
}

// 이번 주만 다른 일정 하나(#30). date 는 그 주 안 KST 날짜, 분은 그날 0시부터(하루 안)
export class WeekExceptionDto {
  @ApiProperty({ example: '2026-11-05' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;

  @ApiProperty({ minimum: 0, maximum: 1439 })
  @IsInt()
  @Min(0)
  @Max(1439)
  startMin: number;

  @ApiProperty({ minimum: 1, maximum: 1440 })
  @IsInt()
  @Min(1)
  @Max(1440)
  endMin: number;

  @ApiProperty({ example: '야근', maxLength: 20 })
  @IsString()
  @Length(1, 20)
  label: string;

  @ApiProperty({ description: 'false 바빠요(틈 줄어듦) · true 비어요(틈 늘어남, 잠은 안 뺌)' })
  @IsBoolean()
  removes: boolean;
}

export class PutWeekExceptionsDto {
  @ApiProperty({
    type: [WeekExceptionDto],
    maxItems: 50,
    description: '그 주 예외 전체(통째로 바꿈). 빈 배열이면 다 지움',
  })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => WeekExceptionDto)
  exceptions: WeekExceptionDto[];
}

// PUT /v1/weeks/{week}/timetable 입력(#32)
export class PutWeekTimetableDto {
  @ApiProperty({ format: 'uuid', description: '이번 주에 쓸 내 시간표(보관 안 된 것)' })
  @IsUUID()
  timetableId: string;
}

// PUT /v1/weeks/{week}/rest 입력(#34)
export class PutWeekRestDto {
  @ApiProperty({ description: 'true = 이번 주 쉬어가기, false = 다시 시작' })
  @IsBoolean()
  on: boolean;
}

export class WeekShiftDto {
  @ApiProperty({ example: '2026-11-02' }) date: string;
  @ApiProperty() codeId: string;
  @ApiProperty({ example: 'N' }) code: string;
}

// PUT /v1/weeks/{week}/shifts 입력(#31) — 그 주 근무표 통째로(없는 날 = 시간표대로)
export class WeekShiftInput {
  @ApiProperty({ example: '2026-11-02' }) @Matches(/^\d{4}-\d{2}-\d{2}$/) date: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() codeId: string;
}

export class PutWeekShiftsDto {
  @ApiProperty({ type: [WeekShiftInput], maxItems: 7 })
  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => WeekShiftInput)
  shifts: WeekShiftInput[];
}

export class WeekDto {
  @ApiProperty({ example: '2026-10-19', description: 'KST 월요일' }) weekStart: string;
  @ApiProperty({ description: '그 주가 쓰는 시간표(보관된 옛 행일 수 있음 — 고치면 새 행이라)' }) timetableId: string;
  @ApiProperty({ example: '평소' }) timetableName: string;
  @ApiProperty({ description: '쉬어가는 주' }) isRest: boolean;
  @ApiProperty({ description: "목표 조정 제안에 '그대로'를 골랐음(#33) — 그 주엔 다시 안 묻는다" })
  adjustDismissed: boolean;
  @ApiProperty({ description: '이번 주만 다른 일정을 빼고 계산한 틈(분) — 조정 제안의 기준(#33)' })
  plainGapMinutes: number;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) finalizedAt: Date | null;
  @ApiProperty({ type: GapDto, description: '이번 주만 다른 일정까지 반영한 틈(#30)' }) gap: GapDto;
  @ApiProperty({ type: [WeekExceptionDto], description: '그 주 이번 주만 다른 일정(날짜·시각 순)' })
  exceptions: WeekExceptionDto[];
  @ApiProperty({ type: [WeekShiftDto], description: '그 주 근무표(#31) — 날짜 순, 없는 날은 시간표대로' })
  shifts: WeekShiftDto[];
}
