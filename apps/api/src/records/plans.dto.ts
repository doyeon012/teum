import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

// 틈 계획(#207) — API.md plans.
export class PlanDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) challengeId: string;
  @ApiProperty() challengeName: string;
  @ApiProperty({ minimum: 0, maximum: 6, description: '0=월 … 6=일' }) weekday: number;
  @ApiProperty({ description: "그 주의 그 요일 날짜 'YYYY-MM-DD'(KST)" }) date: string;
  @ApiProperty() startMin: number;
  @ApiProperty({ description: '그날 안에서 끝(최대 1440)' }) endMin: number;
  @ApiProperty({ description: 'true 매주 · false 그 주만' }) repeats: boolean;
  @ApiProperty({ description: '그 날(KST) 그 챌린지의 끝난 기록이 있음' }) done: boolean;
}

export class PlanListDto {
  @ApiProperty({ description: 'KST 월요일' }) weekStart: string;
  @ApiProperty({ type: [PlanDto] }) plans: PlanDto[];
}

export class CreatePlanDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  challengeId: string;

  @ApiProperty({ minimum: 0, maximum: 6, description: '0=월 … 6=일' })
  @IsInt()
  @Min(0)
  @Max(6)
  weekday: number;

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

  @ApiProperty({ description: 'true 매주 · false 이번 주만' })
  @IsBoolean()
  repeats: boolean;
}

export class UpdatePlanDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  challengeId?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 1439 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1439)
  startMin?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 1440 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  endMin?: number;
}
