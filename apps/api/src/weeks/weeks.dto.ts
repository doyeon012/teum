import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, ValidateNested } from 'class-validator';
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

export class WeekDto {
  @ApiProperty({ example: '2026-10-19', description: 'KST 월요일' }) weekStart: string;
  @ApiProperty({ example: '평소' }) timetableName: string;
  @ApiProperty({ description: '쉬어가는 주' }) isRest: boolean;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) finalizedAt: Date | null;
  @ApiProperty({ type: GapDto }) gap: GapDto;
}
