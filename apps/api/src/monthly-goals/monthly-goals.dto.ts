import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateIf } from 'class-validator';

export const GOAL_UNITS = ['minutes', 'count'] as const;
export type GoalUnit = (typeof GOAL_UNITS)[number];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export class MonthlyGoalDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: '2026-11', description: 'YYYY-MM' }) month: string;
  @ApiProperty({ example: '이직 서류 넣기' }) sentence: string;
  @ApiProperty({ nullable: true, type: Number, description: '선택 — 분 또는 회' }) target: number | null;
  @ApiProperty({ nullable: true, enum: GOAL_UNITS }) unit: GoalUnit | null;
  @ApiProperty({ nullable: true, type: String }) categoryId: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time', description: "'끝냈어요'" }) doneAt: Date | null;
}

export class MonthlyGoalsDto {
  @ApiProperty({ example: '2026-11' }) month: string;
  @ApiProperty({ type: [MonthlyGoalDto], description: '만든 순서' }) goals: MonthlyGoalDto[];
}

export class CreateMonthlyGoalDto {
  @ApiProperty({ example: '2026-12', description: 'YYYY-MM — 이번 달 또는 다음 달(그 주 목요일 기준)' })
  @Matches(MONTH)
  month: string;

  @ApiPropertyOptional({ description: '1~60자. copyFrom 이 없으면 필수' })
  @ValidateIf((o: CreateMonthlyGoalDto) => o.copyFrom === undefined || o.sentence !== undefined)
  @IsString()
  @Length(1, 60)
  sentence?: string;

  @ApiPropertyOptional({ nullable: true, type: Number, description: '선택. 있으면 unit 도' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  target?: number | null;

  @ApiPropertyOptional({ nullable: true, enum: GOAL_UNITS })
  @IsOptional()
  @IsIn(GOAL_UNITS)
  unit?: GoalUnit | null;

  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', description: "지난달 목표 불러오기 — 그 목표의 문장·숫자·카테고리를 복사('끝냈어요'는 안 옮김)" })
  @IsOptional()
  @IsUUID()
  copyFrom?: string;
}

export class UpdateMonthlyGoalDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 60) sentence?: string;
  @ApiPropertyOptional({ nullable: true, type: Number, description: 'null 이면 숫자 없앰(unit 도)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  target?: number | null;
  @ApiPropertyOptional({ nullable: true, enum: GOAL_UNITS }) @IsOptional() @IsIn(GOAL_UNITS) unit?: GoalUnit | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid' }) @IsOptional() @IsUUID() categoryId?: string | null;
  @ApiPropertyOptional({ description: "true = '끝냈어요', false = 되돌리기" }) @IsOptional() @IsBoolean() done?: boolean;
}
