import { ApiProperty } from '@nestjs/swagger';
import { MEASURES, type Measure } from '../challenges/challenge.entity.js';
import { GOAL_UNITS, type GoalUnit } from '../monthly-goals/monthly-goals.dto.js';

export class MonthGoalResultDto {
  @ApiProperty() id: string;
  @ApiProperty() sentence: string;
  @ApiProperty({ nullable: true, type: Number }) target: number | null;
  @ApiProperty({ nullable: true, enum: GOAL_UNITS }) unit: GoalUnit | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time', description: "'끝냈어요'" }) doneAt: Date | null;
  @ApiProperty({ description: '연결된 시간 챌린지에서 그 달에 쌓인 분' }) minutes: number;
  @ApiProperty({ description: '연결된 횟수·습관 챌린지에서 그 달에 쌓인 회' }) count: number;
  @ApiProperty({ type: [String], description: '연결된 챌린지 이름(만든 순서)' }) challenges: string[];
}

export class MonthChallengeResultDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: MEASURES }) measure: Measure;
  @ApiProperty() isHabit: boolean;
  @ApiProperty({ description: '그 달 목표 — 쉬어간 주만큼 줄인 값(#34)' }) target: number;
  @ApiProperty() progress: number;
  @ApiProperty({ nullable: true, type: Number, description: '0~1. 목표 0 이면 null. 확정 뒤엔 저장값' }) achievedRate: number | null;
}

export class MonthReviewDto {
  @ApiProperty({ example: '2026-11' }) month: string;
  @ApiProperty({ description: '달 확정(다음 달 1일 12:00) 전이면 false — 바뀔 수 있어요' }) finalized: boolean;
  @ApiProperty({ type: [MonthGoalResultDto] }) goals: MonthGoalResultDto[];
  @ApiProperty({ type: [MonthChallengeResultDto], description: '그 달 달 챌린지 결과' }) challenges: MonthChallengeResultDto[];
}
