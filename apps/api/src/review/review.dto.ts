import { BattleResultDto } from '../battles/battles.dto.js';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsUUID, ValidateNested } from 'class-validator';
import { MEASURES, type Measure, PERIODS, type Period } from '../challenges/challenge.entity.js';

export const OUTCOMES = ['carry', 'stop'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export class ReviewCategoryDto {
  @ApiProperty({ nullable: true, type: String, description: '대분류 id. 카테고리 없는 챌린지는 null' }) id:
    string | null;
  @ApiProperty({ description: "대분류 이름(소분류는 위로 올려 합침). 없으면 '분류 없음'" }) name: string;
  @ApiProperty({ description: '분 — 기록을 기간 경계로 잘라 더함(챌린지끼리 겹쳐도 각자)' }) minutes: number;
}

export class ReviewChallengeDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: MEASURES }) measure: Measure;
  @ApiProperty({ enum: PERIODS }) period: Period;
  @ApiProperty() isHabit: boolean;
  @ApiProperty({ description: '그 기간 목표(분 또는 회). 0 = 정하지 않음' }) target: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: "목표 조정(#33) 전 목표 — '3h → 2h 30m 조정'. 조정 안 했으면 null",
  })
  originalTarget: number | null;
  @ApiProperty({ nullable: true, type: Number }) minSessionMinutes: number | null;
  @ApiProperty({
    description:
      '그 기간 진행(분 또는 회). 마감 뒤 올라온 기록은 안 셈. 확정 뒤엔 저장 달성률 × 목표. 달 챌린지는 그 달 지금까지',
  })
  progress: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: '달성률 0~1. 확정 뒤엔 저장값. 목표 0이면 null(✓·숫자 없이 사실만)',
  })
  achievedRate: number | null;
  @ApiProperty({ description: '못 채운 양(분 또는 회). 목표 0이면 0' }) shortfall: number;
  @ApiProperty({ nullable: true, enum: OUTCOMES, description: '고른 결과. 아직 안 골랐으면 null' })
  outcome: Outcome | null;
  @ApiProperty({ description: '끝낸(보관한) 챌린지' }) archived: boolean;
  @ApiProperty({
    nullable: true,
    type: String,
    description: "끝낸 날(KST 'YYYY-MM-DD'). 안 끝냈으면 null — 같은 이름 챌린지와 구분(#165)",
  })
  archivedOn: string | null;
  @ApiProperty({
    description:
      "'다음 주로'·'여기까지'를 고를 수 있는지 — 주 챌린지이고 끝내지 않았고, 회고를 끝낼 수 있는 주(일요일부터 이번 주, 지난주)일 때만(달은 월 회고 ④)",
  })
  choosable: boolean;
}

export class ReviewDto {
  @ApiProperty({ example: '2026-10-19' }) weekStart: string;
  @ApiProperty({ example: '2026-10-25' }) weekEnd: string;
  @ApiProperty({ description: "확정됐는지. false 면 숫자 옆에 '바뀔 수 있어요'" }) finalized: boolean;
  @ApiProperty({
    description: '첫 주(그 주 전에 끝난 기간 목표가 없음) — 카테고리·기록 안 된 시간을 숨기고 조언 한 줄',
  })
  firstWeek: boolean;
  @ApiProperty() isRest: boolean;
  @ApiProperty({ nullable: true, type: Number, description: '그 주 틈. 주 행이 없으면 null' }) gapMinutes:
    number | null;
  @ApiProperty({
    description: '챌린지에 쓴 시간 = 그 주 기록을 겹침 합쳐 자른 분(틈을 넘으면 틈까지). 확정 뒤엔 filled_minutes',
  })
  usedMinutes: number;
  @ApiProperty({ nullable: true, type: Number, description: '기록 안 된 시간 = 틈 − 쓴 시간. 틈 없으면 null' })
  unrecordedMinutes: number | null;
  @ApiProperty({ type: [ReviewCategoryDto], description: '그 주 카테고리별 합(대분류), 큰 순, 0분 뺌' })
  categories: ReviewCategoryDto[];
  @ApiProperty({
    type: [ReviewChallengeDto],
    description: '그 주 챌린지 결과(주 챌린지 + 그 주가 속한 달의 달 챌린지)',
  })
  challenges: ReviewChallengeDto[];
  @ApiProperty({ type: [ReviewCategoryDto], description: '쌓인 것: 그 주가 속한 달의 카테고리 위 2개(지금까지)' })
  monthCategories: ReviewCategoryDto[];
  @ApiProperty({ description: '쌓인 것: 그 해(그 주 목요일의 해) 해본 챌린지 수' }) yearChallenges: number;
  @ApiProperty({ description: '그 주까지 연속(확정 뒤엔 저장값). 0 이면 조용히 안 보임' }) streak: number;
  @ApiProperty({ description: '최고 연속' }) bestStreak: number;
  @ApiProperty({ nullable: true, type: String, description: '한 줄 조언. 기록이 없던 주, 첫 주의 50% 미만·100%' })
  advice: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time', description: '회고를 끝낸 때' })
  reviewedAt: Date | null;
  @ApiProperty({
    type: BattleResultDto,
    nullable: true,
    description: '그 주 팀 대결 결과(#43) — 대결이 없었거나 첫 주면 null',
  })
  battle: BattleResultDto | null;
}

export class ReviewChoiceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  challengeId: string;

  @ApiProperty({
    enum: OUTCOMES,
    description:
      "carry = '다음 주로'(같은 목표로 다음 주 행 + 못 채운 양 표시), stop = '이번 주는 여기까지'(못 채운 양을 안 넘김 — 챌린지는 안 끝남)",
  })
  @IsIn(OUTCOMES)
  outcome: Outcome;
}

// POST /v1/weeks/{week}/review — 안 보낸 챌린지는 stop. 다시 보내면 덮어쓴다.
export class SubmitReviewDto {
  @ApiProperty({ type: [ReviewChoiceDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ReviewChoiceDto)
  choices: ReviewChoiceDto[];
}
